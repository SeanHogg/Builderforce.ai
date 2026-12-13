/**
 * The CLOUD executor of the workforce tools (`runtime.workforce_*`, WC-G019): a session whose manifest agents run in
 * the session's headless container (`api/session-container`, the runtime's own launcher page and
 * `createWorkforceRuntime`), answered here for a server-side caller (a cloud agent run) that has no tab to reach.
 *
 * The workforce SEMANTICS are the runtime's: the container answers with the runtime's own `WorkforceToolResult`
 * (`createWorkforceRuntime().call`), and the contract's ONE mapping of it onto the stable refusal codes
 * (`workforceToolAnswer`, `creation-canvas-contract`) answers it — the same mapping the browser executor uses; only
 * `target` differs (`'container'`).
 *
 * The host is a port: the application layer states what it needs (a reply, or "no container run is attached"), the
 * Durable Object proxy is the adapter (`infrastructure/relay/sessionContainerWorkforceHost.ts`).
 */
import {
  workforceToolAnswer,
  type RuntimeToolId,
  type WorkforceRuntimeAnswer,
} from '@builderforce/creation-canvas-contract';

type Json = Record<string, unknown>;

/** The runtime's `WorkforceToolResult` as it crosses the container's wire. */
export type ContainerWorkforceAnswer = WorkforceRuntimeAnswer;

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

/** Pick the arguments the workforce tools define; nothing else is forwarded. */
export function workforceArgsOf(args: Json): ContainerWorkforceArgs {
  return {
    ...(typeof args.agentId === 'string' ? { agentId: args.agentId } : {}),
    ...(typeof args.task === 'string' ? { task: args.task } : {}),
    ...(args.start === true ? { start: true } : {}),
  };
}

/** The contract's answer for one runtime reply from the container. */
export function containerWorkforceAnswer(answer: ContainerWorkforceAnswer, args: ContainerWorkforceArgs): Json {
  return workforceToolAnswer(answer, { target: 'container', agentId: args.agentId });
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
    return { ok: false, target: 'container', code: 'container_unreachable', reason: `The session container did not answer (${error instanceof Error ? error.message : String(error)}).` };
  }
  return answer ? containerWorkforceAnswer(answer, args) : notAttached();
}
