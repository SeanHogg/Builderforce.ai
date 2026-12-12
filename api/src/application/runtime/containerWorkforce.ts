/**
 * The CLOUD executor of the workforce tools (`runtime.workforce_*`, WC-G019): a session whose manifest agents run in
 * the session's headless container (`api/session-container`, the runtime's own launcher page and
 * `createWorkforceRuntime`), answered here for a server-side caller (a cloud agent run) that has no tab to reach.
 *
 * The workforce SEMANTICS are the runtime's: the container answers with the runtime's own `WorkforceToolResult`
 * (`createWorkforceRuntime().call`) and this maps its refusals onto the contract's stable codes
 * (`creation-canvas-contract` `WORKFORCE_*`), the same codes the browser executor
 * (`frontend/src/lib/workforce/workforceTools.ts`) answers with — only `target` differs (`'container'`).
 *
 * The host is a port: the application layer states what it needs (a reply, or "no container run is attached"), the
 * Durable Object proxy is the adapter (`infrastructure/relay/sessionContainerWorkforceHost.ts`).
 */
import {
  WORKFORCE_NO_MODEL,
  WORKFORCE_NOT_DECLARED,
  WORKFORCE_NOT_LAUNCHED,
  type RuntimeToolId,
} from '@builderforce/creation-canvas-contract';

type Json = Record<string, unknown>;

/** The runtime's `WorkforceRefusal` as it crosses the container's wire. */
export interface ContainerWorkforceRefusal {
  code: string;
  detail: string;
  grants?: string;
}

/** The runtime's `WorkforceToolResult` as it crosses the container's wire. */
export type ContainerWorkforceAnswer =
  | { ok: true; result: Json }
  | { ok: false; refusal: ContainerWorkforceRefusal };

/** The arguments a workforce tool takes — the only keys that reach the container. */
export interface ContainerWorkforceArgs {
  agentId?: string;
  task?: string;
  start?: boolean;
}

/**
 * Where a workforce tool call reaches a LIVE container run of the project's session.
 * Resolves `null` when no container run is attached (no app session, no container binding, or the run is not live);
 * never starts a container to find out.
 */
export interface ContainerWorkforceHost {
  call(projectId: number, tool: RuntimeToolId, args: ContainerWorkforceArgs): Promise<ContainerWorkforceAnswer | null>;
}

const base = { target: 'container' as const };

/** Pick the arguments the workforce tools define; nothing else is forwarded. */
export function workforceArgsOf(args: Json): ContainerWorkforceArgs {
  return {
    ...(typeof args.agentId === 'string' ? { agentId: args.agentId } : {}),
    ...(typeof args.task === 'string' ? { task: args.task } : {}),
    ...(args.start === true ? { start: true } : {}),
  };
}

/** The contract's answer for one runtime reply. */
export function containerWorkforceAnswer(answer: ContainerWorkforceAnswer, args: ContainerWorkforceArgs): Json {
  if (answer.ok) return { ok: true, ...base, ...answer.result };
  const { refusal } = answer;
  switch (refusal.code) {
    case 'not-declared':
      return { ok: false, ...base, code: WORKFORCE_NOT_DECLARED, reason: "The running app's manifest declares no agents." };
    case 'no-model':
      return {
        ok: false, ...base, code: WORKFORCE_NO_MODEL,
        reason: 'The manifest declares agents but no `ai` resource for them to think with. Add one (`resources: { ai: { type: "ai" } }`).',
      };
    case 'not-launched':
      return { ok: false, ...base, code: WORKFORCE_NOT_LAUNCHED, reason: 'No workforce is launched for this app. Call runtime.workforce_launch first.' };
    case 'invalid-argument':
      return { ok: false, ...base, code: 'invalid_argument', reason: refusal.detail };
    case 'refused': {
      const agentId = args.agentId?.trim();
      return { ok: false, ...base, code: 'refused', ...(agentId ? { agentId } : {}), reason: refusal.detail, ...(refusal.grants ? { grants: refusal.grants } : {}) };
    }
    default:
      return { ok: false, ...base, code: refusal.code, reason: refusal.detail };
  }
}

/**
 * Route one workforce tool to the project's live container run. `notAttached` is the answer when none is attached
 * (the caller's own `workforceNotAttached()`), so that shape stays stated in one place.
 */
export async function runContainerWorkforceTool(
  host: ContainerWorkforceHost | undefined,
  tool: RuntimeToolId,
  projectId: number,
  rawArgs: Json,
  notAttached: () => Json,
): Promise<Json> {
  if (!host) return notAttached();
  const args = workforceArgsOf(rawArgs);
  let answer: ContainerWorkforceAnswer | null;
  try {
    answer = await host.call(projectId, tool, args);
  } catch (error) {
    // A container that cannot be reached is reported with why, never read as "nothing attached".
    return { ok: false, ...base, code: 'container_unreachable', reason: `The session container did not answer (${error instanceof Error ? error.message : String(error)}).` };
  }
  return answer ? containerWorkforceAnswer(answer, args) : notAttached();
}
