/**
 * Drives a `protocol: "acp"` CLI backend: one ACP agent process per turn, its session resumed across turns via `session/load`.
 * Reply chunks stream as assistant agent events; tool permissions go to the Gateway approval flow (`exec.approval.request`).
 */

import type {
  ContentBlock,
  PermissionOption,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionNotification,
} from "@agentclientprotocol/sdk";
import { buildCliBackendEnv } from "../agents/cli-runner/env.js";
import type { ImageContent } from "../builderforce/model/types.js";
import { classifyFailoverReason } from "../agents/embedded-helpers.js";
import { FailoverError, resolveFailoverStatus } from "../agents/failover-error.js";
import { callGatewayTool } from "../agents/tools/gateway.js";
import type { CliBackendConfig } from "../config/types.js";
import { emitAgentEvent } from "../infra/agent-events.js";
import {
  DEFAULT_EXEC_APPROVAL_TIMEOUT_MS,
  type ExecApprovalDecision,
  type ExecHost,
} from "../infra/exec-approvals.js";
import { createSubsystemLogger } from "../logging/subsystem.js";
import { EXEC_APPROVAL_OPTIONS } from "./approval-bridge.js";
import { createAcpClient, type AcpClientHandle } from "./client.js";

const log = createSubsystemLogger("agent/acp");

/** The Gateway call outlives the approval it waits on, so a timed-out approval answers (null) before the call itself gives up. */
const APPROVAL_CALL_GRACE_MS = 10_000;
/** The ACP agent runs its tools on the Gateway host. */
const APPROVAL_HOST: ExecHost = "gateway";
const ASSISTANT_STREAM = "assistant";

type PermissionOptionKind = PermissionOption["kind"];

/** Preferred agent option kinds for a Gateway decision's kind, best first. */
const OPTION_KIND_FALLBACKS: Record<PermissionOptionKind, PermissionOptionKind[]> = {
  allow_once: ["allow_once", "allow_always"],
  allow_always: ["allow_always", "allow_once"],
  reject_once: ["reject_once", "reject_always"],
  reject_always: ["reject_always", "reject_once"],
};

export type AcpBackendResult = { text: string; acpSessionId: string; stopReason: string };

export type AcpPermissionContext = {
  workspaceDir: string;
  sessionKey?: string;
  agentId?: string;
};

function cancelledPermission(): RequestPermissionResponse {
  return { outcome: { outcome: "cancelled" } };
}

function isExecApprovalDecision(value: unknown): value is ExecApprovalDecision {
  return EXEC_APPROVAL_OPTIONS.some((option) => option.optionId === value);
}

/** The agent's own option matching a Gateway decision (agents choose their option ids; the kind is the shared vocabulary). */
export function selectPermissionOption(
  options: readonly PermissionOption[],
  decision: ExecApprovalDecision,
): PermissionOption | undefined {
  const kind = EXEC_APPROVAL_OPTIONS.find((option) => option.optionId === decision)?.kind;
  if (!kind) {
    return undefined;
  }
  for (const candidate of OPTION_KIND_FALLBACKS[kind]) {
    const match = options.find((option) => option.kind === candidate);
    if (match) {
      return match;
    }
  }
  return undefined;
}

/**
 * Resolves an ACP permission request through the Gateway approval flow. No decision (approval timed out, no approver
 * connected, Gateway unreachable) cancels the tool call, the same outcome as the exec approval timeout's deny.
 */
export async function requestAcpPermissionApproval(
  request: RequestPermissionRequest,
  ctx: AcpPermissionContext,
): Promise<RequestPermissionResponse> {
  const title = request.toolCall?.title?.trim() || request.toolCall?.toolCallId || "tool";
  let decisionValue: unknown;
  try {
    const result = await callGatewayTool<{ decision?: unknown }>(
      "exec.approval.request",
      { timeoutMs: DEFAULT_EXEC_APPROVAL_TIMEOUT_MS + APPROVAL_CALL_GRACE_MS },
      {
        command: title,
        cwd: ctx.workspaceDir,
        host: APPROVAL_HOST,
        agentId: ctx.agentId ?? null,
        sessionKey: ctx.sessionKey ?? null,
        timeoutMs: DEFAULT_EXEC_APPROVAL_TIMEOUT_MS,
      },
    );
    decisionValue = result?.decision;
  } catch (err) {
    log.warn(`acp permission denied (approval-request-failed): ${title}: ${String(err)}`);
    return cancelledPermission();
  }
  if (!isExecApprovalDecision(decisionValue)) {
    log.warn(`acp permission denied (approval-timeout): ${title}`);
    return cancelledPermission();
  }
  const option = selectPermissionOption(request.options ?? [], decisionValue);
  if (!option) {
    log.warn(`acp permission cancelled: agent offered no option for ${decisionValue}: ${title}`);
    return cancelledPermission();
  }
  return { outcome: { outcome: "selected", optionId: option.optionId } };
}

function toFailoverError(err: unknown, target: { provider?: string; model?: string }): FailoverError {
  if (err instanceof FailoverError) {
    return err;
  }
  const message = err instanceof Error ? err.message : String(err);
  const reason = classifyFailoverReason(message) ?? "unknown";
  return new FailoverError(message || "ACP agent failed.", {
    reason,
    provider: target.provider,
    model: target.model,
    status: resolveFailoverStatus(reason),
    cause: err,
  });
}

/** Rejects with `reason()` once `signal` aborts; settles with `promise` otherwise. */
function raceAbort<T>(promise: Promise<T>, signal: AbortSignal, reason: () => Error): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(reason());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(reason());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/** Rejects when the agent process exits before the turn finishes. */
function rejectOnExit(handle: AcpClientHandle): Promise<never> {
  return new Promise<never>((_, reject) => {
    handle.agent.once("exit", (code, signal) => {
      reject(new Error(`ACP agent exited (code=${code ?? "null"} signal=${signal ?? "none"})`));
    });
  });
}

export async function runAcpBackend(params: {
  backend: CliBackendConfig;
  workspaceDir: string;
  prompt: string;
  runId: string;
  timeoutMs: number;
  acpSessionId?: string;
  images?: ImageContent[];
  provider?: string;
  model?: string;
  sessionKey?: string;
  agentId?: string;
}): Promise<AcpBackendResult> {
  const target = { provider: params.provider, model: params.model };
  const timeoutError = () =>
    new FailoverError(`ACP agent exceeded timeout (${Math.round(params.timeoutMs / 1000)}s) and was cancelled.`, {
      reason: "timeout",
      ...target,
      status: resolveFailoverStatus("timeout"),
    });
  const permissionCtx: AcpPermissionContext = {
    workspaceDir: params.workspaceDir,
    sessionKey: params.sessionKey,
    agentId: params.agentId,
  };

  let text = "";
  // `session/load` replays the earlier conversation as updates; only this turn's reply is emitted and returned.
  let prompting = false;
  const onSessionUpdate = (notification: SessionNotification) => {
    const update = notification.update;
    if (!prompting || update.sessionUpdate !== "agent_message_chunk") {
      return;
    }
    const content = update.content;
    if (content?.type !== "text") {
      return;
    }
    text += content.text;
    emitAgentEvent({ runId: params.runId, stream: ASSISTANT_STREAM, data: { text: content.text } });
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  const handlePromise = createAcpClient({
    cwd: params.workspaceDir,
    serverCommand: params.backend.command,
    serverArgs: params.backend.args,
    env: buildCliBackendEnv(params.backend),
    loadSessionId: params.acpSessionId,
    onSessionUpdate,
    onPermission: (request) => requestAcpPermissionApproval(request, permissionCtx),
  });
  // A handle that arrives after the timeout fired is never used; its process must not outlive the run.
  handlePromise.then(
    (late) => {
      if (controller.signal.aborted) {
        late.agent.kill();
      }
    },
    () => undefined, // the rejection is raised to the caller by the race below
  );

  let handle: AcpClientHandle | undefined;
  try {
    const opened = await raceAbort(handlePromise, controller.signal, timeoutError);
    handle = opened;
    const { client, agent, sessionId } = opened;
    controller.signal.addEventListener(
      "abort",
      () => {
        client.cancel({ sessionId }).then(
          () => agent.kill(),
          (err: unknown) => {
            log.warn(`acp cancel failed: run=${params.runId} session=${sessionId}: ${String(err)}`);
            agent.kill();
          },
        );
      },
      { once: true },
    );

    prompting = true;
    const response = await raceAbort(
      Promise.race([
        client.prompt({
          sessionId,
          prompt: [
            { type: "text", text: params.prompt },
            ...(params.images ?? []).map(
              (image): ContentBlock => ({ type: "image", data: image.data, mimeType: image.mimeType }),
            ),
          ],
        }),
        rejectOnExit(opened),
      ]),
      controller.signal,
      timeoutError,
    );
    return { text, acpSessionId: sessionId, stopReason: response.stopReason };
  } catch (err) {
    throw toFailoverError(err, target);
  } finally {
    clearTimeout(timer);
    if (handle && !controller.signal.aborted) {
      handle.agent.kill();
    }
  }
}
