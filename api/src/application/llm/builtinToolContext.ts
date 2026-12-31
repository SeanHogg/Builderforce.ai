/**
 * The built-in tool CONTEXT primitives — the caller identity a first-party MCP tool
 * runs as, how a tool replays an existing HTTP route under that identity, and the shape
 * of one catalog row.
 *
 * ── WHY THIS IS ITS OWN MODULE ───────────────────────────────────────────────────
 * `builtinMcpService` owns the CATALOG. A domain large enough to declare its own rows in
 * its own module (the career tools do) needs these three things and nothing else from
 * it — and importing them from the catalog module put a runtime cycle between the two.
 * The cycle happened to be safe, which is the worst kind: it survives until someone
 * moves a `const` above a function declaration and then fails at module-evaluation time,
 * in production, with a message about an uninitialised binding.
 *
 * So the primitives live here, both modules depend on this one, and neither depends on
 * the other. `builtinMcpService` re-exports them, so every existing importer is
 * unaffected.
 */

import { signJwt, signOpaqueJwt } from '../../infrastructure/auth/JwtService';
import { parseMachineSubject } from '../../infrastructure/auth/machineSubject';
import { TenantRole } from '../../domain/shared/types';
import { resolveRouteReplay, type RouteReplay } from './routeReplay';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { ProjectService } from '../project/ProjectService';
import type { TaskService } from '../task/TaskService';

type Json = Record<string, unknown>;

export interface BuiltinCtx {
  db: Db;
  tenantId: number;
  projects: ProjectService;
  tasks: TaskService;
  /** Worker env — present when the caller threads it (needed by tools that
   *  decrypt integration credentials / reach external providers, e.g. migration). */
  env?: Env;
  /** Authed user id (createdBy on migration runs), when known. */
  userId?: string | null;
  /**
   * The CLOUD AGENT making this call (`ide_agents.id` / published ref), when the caller
   * is an agent rather than a person. Carried into the replay JWT as the signed `agt`
   * claim so a replayed WRITE is credited to the agent.
   *
   * The cloud-agent engine also passes this ref as `userId` (it is what `createdBy`
   * columns have always recorded for agent-authored rows, and changing that would
   * rewrite existing authorship). This field is what lets the replayed route tell the
   * two apart instead of reading an agent ref as a person.
   */
  agentRef?: string | null;
  /**
   * The chat the HOST says this call runs in — a cloud run's originating chat, or the
   * chat an addressed-agent reply answers in. Set only by server code from its own
   * trusted state, NEVER from tool arguments. It is what lets a self-acting agent reach
   * its own host chat (see `chatAccessUserFor`) without granting it any other chat.
   */
  hostChatId?: number | null;
  /** The caller's role — used to mint a replay JWT for gateway-key callers. */
  role?: TenantRole;
  /** The caller's raw Bearer token — forwarded on route replay when it's a JWT
   *  (a real user) so the replayed route runs with the caller's exact identity. */
  authToken?: string | null;
  /** How a replayed `/api/*` route is served. Bound to the in-process app on
   *  `builderforce-api`, to `env.API.fetch` on `builderforce-gateway` — this
   *  context never imports the composition root (see routeReplay.ts). */
  replay?: RouteReplay;
  /** The request's ExecutionContext — passed to the replay so replayed routes'
   *  `waitUntil` side-effects don't throw. */
  executionCtx?: ExecutionContext;
  /**
   * Provenance for a belief written through a tool (ticket 5301). Present only when
   * the caller actually has them — the Brain reply loop and the REST gateway relay do
   * not, and a missing field stays unset rather than being invented. `executionId` is
   * the run that formed the belief; `origin` is what producing it cost, recorded in
   * the existing origin-cost columns (there is no standalone origin-model column).
   */
  executionId?: number | null;
  origin?: { model: string; promptTokens: number; completionTokens: number } | null;
}

/**
 * A replayed route answered non-2xx.
 *
 * Carries the route's OWN status instead of collapsing to a generic failure. `statusOf`
 * (domain/shared/errors) honours an integer `status` in 400-599, so `/v1/mcp/call`
 * answers a replayed 403 as 403 — it used to throw a bare `Error`, which `statusOf` read
 * as 500 and the handler relayed as a 502. A model shown "502" retries the call; shown
 * "403 manager role required" it reads the remedy and fixes the cause.
 *
 * The MESSAGE is unchanged (`<METHOD> <path> → <status> <body>`): it is what the model
 * reads, and string assertions across the tool tests match on it.
 */
export class ReplayRouteError extends Error {
  /** The replayed route's HTTP status, verbatim. */
  readonly status: number;
  /** The route's parsed JSON body (or its raw text when it was not JSON) — so a caller
   *  can read `{ error, remedy, projectId }` without re-parsing the message. */
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'ReplayRouteError';
    this.status = status;
    this.body = body;
  }
}

/**
 * Whether URL parsing would resolve a `.` or `..` segment of this path, so the request would
 * reach a different route than the one the tool named. `encodeURIComponent('..')` is still `..`,
 * so encoding an argument does not prevent it. Matches what the URL parser treats as a dot
 * segment: spaces and control characters at either end are stripped, tabs and newlines are
 * dropped anywhere, `%2e` counts as a dot, and `\` separates segments.
 */
function hasDotSegment(path: string): boolean {
  // Walked from each end: a trailing-run regex reads a long inner run of spaces again from every space in it.
  let start = 0;
  let end = path.length;
  while (start < end && path.charCodeAt(start) <= 32) start += 1;
  while (end > start && path.charCodeAt(end - 1) <= 32) end -= 1;
  const pathname = path.slice(start, end).replace(/[\t\n\r]/g, '').split(/[?#]/, 1)[0]!;
  return pathname.split(/[\\/]/).some((segment) => /^(?:\.|%2e){1,2}$/i.test(segment));
}

/**
 * Run a platform action by REPLAYING the real `/api/*` route in-process (reuses
 * its logic AND its role-gate authz — the single source of truth). Forwards the
 * caller's JWT when present (real-user identity/role/segment); mints a short-lived
 * tenant JWT for gateway-key callers (bfk_/bfa_). Used for the heavy/computed/auth
 * tail that isn't a simple table op (executions dispatch, decks, analytics, …).
 */
export async function replayRoute(
  ctx: BuiltinCtx,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: Json,
  /** Send `body.text` as a raw text/plain body instead of JSON (e.g. project file
   *  contents, whose route reads `c.req.text()`). `form` sends a multipart body (e.g. a
   *  site publish) — no content-type is set so `Request` writes the boundary itself.
   *  Precedence: `rawText`, then `form`, then the JSON `body`.
   *  `rawResponse` returns a 2xx body as its exact text, never parsed (file contents: a
   *  package.json is text here, not an object). A failure still throws with the parsed body. */
  opts?: { rawText?: string; form?: FormData; rawResponse?: boolean },
): Promise<unknown> {
  if (!ctx.env) throw new Error('route replay unavailable in this context');
  if (hasDotSegment(path)) {
    const refusal = { error: 'Path segments "." and ".." are not allowed' };
    throw new ReplayRouteError(`${method} ${path} → 400 ${JSON.stringify(refusal)}`.slice(0, 400), 400, refusal);
  }
  // The port decides WHERE a replay is served: an explicit per-call binding wins,
  // else the one this Worker configured at module load (in-process app on the API,
  // the API service binding on the gateway). This module never imports the
  // composition root — that is the whole point of the port (routeReplay.ts).
  const replay = resolveRouteReplay(ctx.replay);
  if (!replay) throw new Error('route replay unavailable in this context');
  const auth = resolveReplayAuth({
    authToken: ctx.authToken,
    agentRef: ctx.agentRef,
    userId: ctx.userId,
  });
  const bearer = auth.kind === 'forward'
    ? auth.forwardToken
    : auth.kind === 'user'
      ? await signInProcessUserToken(ctx.env.JWT_SECRET, { sub: auth.subject, tid: ctx.tenantId, role: ctx.role ?? TenantRole.VIEWER })
      : await signJwt(
        {
          sub: auth.subject,
          tid: ctx.tenantId,
          // Fail closed: a caller with no known role replays as the least-privileged role.
          role: ctx.role ?? TenantRole.VIEWER,
          // Signed authorship: when an AGENT is driving this call, the replayed route
          // credits the agent instead of mistaking its ref in `sub` for a user id.
          ...(ctx.agentRef ? { agt: ctx.agentRef } : {}),
        },
        ctx.env.JWT_SECRET,
      );
  const headers: Record<string, string> = { authorization: `Bearer ${bearer}` };
  const rawText = opts?.rawText;
  const form = opts?.form;
  if (rawText !== undefined) headers['content-type'] = 'text/plain';
  else if (form === undefined && body !== undefined) headers['content-type'] = 'application/json';
  const req = new Request(`https://internal${path}`, {
    method,
    headers,
    body: rawText !== undefined
      ? rawText
      : form !== undefined
        ? form
        : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const noopCtx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
  const res = await replay(req, ctx.env, ctx.executionCtx ?? noopCtx);
  const text = await res.text();
  if (res.ok && opts?.rawResponse) return text;
  let parsed: unknown;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  if (!res.ok) {
    const detail = typeof parsed === 'object' && parsed ? JSON.stringify(parsed) : String(parsed);
    throw new ReplayRouteError(`${method} ${path} → ${res.status} ${detail}`.slice(0, 400), res.status, parsed);
  }
  return parsed;
}

/** The machine subject a replay runs as when no person can be named for it. */
export const REPLAY_MACHINE_SUBJECT = 'agentHost:mcp';

/** How long an in-process replay token lives. It never leaves the isolate — the
 *  request is handed straight to `app.request` — so it only has to outlive one call. */
const IN_PROCESS_TOKEN_TTL_SECONDS = 300;

type ReplayAuthPlan =
  /** A real person's still-authoritative bearer token. Never set for an agent run. */
  | { kind: 'forward'; forwardToken: string; subject: string }
  /** Mint an in-process token AS this person (a gateway-key caller that resolved to a member). */
  | { kind: 'user'; subject: string }
  /** Mint an in-process machine token (an agent run, or a caller nobody can be named for). */
  | { kind: 'machine'; subject: typeof REPLAY_MACHINE_SUBJECT };

/**
 * Decide how an in-process route replay authenticates.
 *
 * Cloud agents must never inherit the web/session JWT that happened to launch a
 * run. A run can outlive that token, and an agent UUID is not a user with an
 * `auth_tokens` row. Minting a fresh machine token per replay keeps the call
 * bounded by the run's tenant/role while the signed `agt` claim above preserves
 * the real agent authorship. Human MCP calls still forward their bearer so
 * session revocation and exact user permissions remain authoritative.
 *
 * A PERSON calling through a gateway key (`bfk_*` — the VS Code editor credential) has
 * no bearer to forward, but they are not anonymous: the gateway resolved the key to its
 * creator (`requireTenantAccess`), and that member's id arrives as `userId`. The replay
 * then runs AS THEM — their id, their role — because a platform tool the editor chat
 * replays is that person acting. Under the machine subject the replayed route filed
 * every write under `agentHost:mcp` and, worse, the recorded override authority for a
 * human-directed run named nobody.
 */
export function resolveReplayAuth(args: {
  authToken?: string | null;
  agentRef?: string | null;
  userId?: string | null;
}): ReplayAuthPlan {
  const token = args.authToken?.trim() ?? '';
  const isGatewayKey = /^(bfk_|bfa_|clk_)/.test(token);
  if (!args.agentRef && token && !isGatewayKey) {
    return { kind: 'forward', forwardToken: token, subject: REPLAY_MACHINE_SUBJECT };
  }
  const userId = args.userId?.trim() ?? '';
  // A machine-shaped id (`agentHost:5`) is not a person; and an agent run's
  // `userId` is its own ref, which the `agentRef` guard above already excluded.
  if (!args.agentRef && userId && parseMachineSubject(userId) === null) {
    return { kind: 'user', subject: userId };
  }
  return { kind: 'machine', subject: REPLAY_MACHINE_SUBJECT };
}

/**
 * An in-process token for a PERSON. Deliberately carries no `jti` and no `sv`: the
 * session-revocation check needs a persisted `auth_tokens` row (one per replay would be
 * a write per tool call for a token that never leaves the isolate), and the session-
 * version check is for tokens that can be stolen. This one cannot — it is handed to
 * `app.request` and discarded — and it is bounded by the gateway key that resolved the
 * member, which is itself revocable and cache-invalidated on revocation.
 */
async function signInProcessUserToken(
  secret: string,
  claims: { sub: string; tid: number; role: TenantRole },
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return signOpaqueJwt({ ...claims, iat: now, exp: now + IN_PROCESS_TOKEN_TTL_SECONDS }, secret);
}

/**
 * One catalog row.
 *
 * Exported (with {@link BuiltinCtx} and {@link replayRoute}) so a large, self-contained
 * domain can declare its own rows in its own module and be spread into `CATALOG` — the
 * career tools do exactly that. The import is type-only in that direction, so there is
 * no runtime cycle; the catalog stays the single advertised source either way.
 */
export type BuiltinTool = import('@builderforce/agent-tools/builtin').BuiltinTool<BuiltinCtx>;

/**
 * The Worker env a tool needs to decrypt credentials or reach an external provider,
 * or a REFUSAL SENTENCE explaining why this caller cannot run it.
 *
 * Every catalog module needs this gate and each had grown its own copy. The gate is
 * shared; the MESSAGE is not, because "not available in this context" is useless to a
 * model — it needs to know which capability is missing and what would restore it. So
 * the domain passes its own sentence and only the check lives in one place.
 *
 * Throwing (rather than returning null) is deliberate: the catalog's runner turns a
 * thrown Error into the tool's error result, so the model reads the sentence verbatim
 * instead of a `TypeError` on `undefined.AUTH_CACHE_KV` three frames down.
 */
export async function getTenantTask(ctx: BuiltinCtx, id: number) {
  const task = await ctx.tasks.getTask(id);
  await ctx.projects.getProject(task.projectId, ctx.tenantId); // throws Forbidden/NotFound on mismatch
  return task;
}

export { resolveTenantTask, titleStartsWithHashRef } from './resolveTenantTask';

export function requireEnv(ctx: BuiltinCtx, unavailableMessage?: string): Env {
  if (!ctx.env) {
    throw new Error(unavailableMessage
      ?? 'This tool requires the worker environment (credential access) and is unavailable in this context');
  }
  return ctx.env;
}
