/**
 * A host dispatch frame (any of `@builderforce/agent-tools`' `HOST_DISPATCH_FRAME_TYPES` — the ONE list the API's `/forward`
 * door refuses) read into the relay task engine's {@link EngineDispatch}: the task, its artifacts, the repo and agent
 * label the API resolved, and the server's decision on the payload (`readRelayDispatchPayload`).
 */
import { CURRENT_ENGINE_ID, type HostDispatchFrameType } from "@builderforce/agent-tools";
import { logWarn } from "../logger.js";
import type { EngineDispatch } from "./agent-engine.js";
import { readRelayDispatchPayload } from "./relayDispatchPayload.js";

const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);
const finiteNumber = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const stringList = (v: unknown): string[] | undefined => (Array.isArray(v) ? (v as string[]) : undefined);

/** The frame as an engine dispatch, or `null` (reported) when it carries no task content. */
export function readRelayDispatchFrame(type: HostDispatchFrameType, msg: Record<string, unknown>): EngineDispatch | null {
  const taskRecord = record(msg.task);
  const title = typeof taskRecord?.title === "string" ? taskRecord.title.trim() : "";
  const description = typeof taskRecord?.description === "string" ? taskRecord.description.trim() : "";
  if (!title && !description) {
    logWarn(`[builderforce] received ${type} without task content`);
    return null;
  }
  const executionId = finiteNumber(msg.executionId);
  const taskId = finiteNumber(msg.taskId);
  const rawArtifacts = record(msg.artifacts);
  const artifacts = rawArtifacts
    ? { skills: stringList(rawArtifacts.skills), personas: stringList(rawArtifacts.personas), content: stringList(rawArtifacts.content) }
    : undefined;
  // One engine — the current version. Any legacy `engine` on the message is ignored (resolveEngine maps everything to it).
  const engine = typeof msg.engine === "string" ? msg.engine : CURRENT_ENGINE_ID;
  // The server's decision (model, modelStrict, sampling, directives) is forwarded as read: each field present only when set.
  // Every RelayDispatchPayload field but policyGates flows into EngineDispatch as-is: a new field there lands here too.
  const { policyGates, ...decision } = readRelayDispatchPayload(msg.payload);
  // Repo coords (for cloning into the ticket workspace) + executing agent label (change traceability) are resolved by the API.
  const repoRaw = record(msg.repo);
  const repo = repoRaw && typeof repoRaw.repoId === "string"
    ? { repoId: repoRaw.repoId, defaultBranch: typeof repoRaw.defaultBranch === "string" ? repoRaw.defaultBranch : null }
    : undefined;
  const agentLabel = typeof msg.agentLabel === "string" ? msg.agentLabel : undefined;

  logWarn(
    `[builderforce] received ${type}${taskId != null ? ` task=${taskId}` : ""}${executionId != null ? ` execution=${executionId}` : ""} engine=${engine}`,
  );
  return {
    sourceType: type,
    title: title || "Assigned task",
    description: description || undefined,
    executionId,
    taskId,
    artifacts,
    engine,
    ...decision,
    repo,
    agentLabel,
    ...(policyGates.length ? { policyGates } : {}),
  };
}
