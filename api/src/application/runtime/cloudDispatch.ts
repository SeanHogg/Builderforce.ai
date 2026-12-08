/**
 * cloudDispatch — the stable public path for how a cloud run is routed and what its execution
 * payload carries. Each concern lives in its own module; this file only re-exports them so every
 * existing import keeps working:
 *
 *   • `cloudSurfaceRouting`   — which surface / executor a run lands on, container health, labels.
 *   • `executionTerminalStatus` — is a run settled.
 *   • `runPayloadReaders`     — `readPayload` / `payloadObject` / `trimmedString`, the primitives.
 *   • `runRolePayload`        — the role, lane and instruction a role run serves.
 *   • `runDispatchPayload`    — launch-time choices (agent, chat, repo, model, bias, stage, gates).
 *   • `runServerStamps`       — what only the server writes (executor, sandbox, reaper flag).
 *   • `runFollowUpPayload`    — follow-up directive and build-failure remediation blocks.
 */
export {
  CLOUD_SURFACES, resolveCloudSurface, chooseCloudExecutor, probeContainerHealth, cloudAgentTypeLabel,
} from './cloudSurfaceRouting';
export type { CloudSurface } from './cloudSurfaceRouting';
export { isTerminalExecutionStatus } from './executionTerminalStatus';
export { readPayload, payloadObject, trimmedString } from './runPayloadReaders';
export {
  isRoleAttributedRun, parseActAsRole, parseReviewRole, parseLaneKey, parseRoleInstruction,
} from './runRolePayload';
export {
  parseCloudAgentRef, parseOriginatingChatId, parseRepoId, parseModel, withDefaultModel,
  parseRoutingBias, parseArcStage, parsePolicyGates, stripClientPolicyGates,
} from './runDispatchPayload';
export {
  stripAdmissionStamps, markReaperRequeued, wasReaperRequeued, parseExecutor, withExecutor,
  withRunSandbox, parseRunSandbox,
} from './runServerStamps';
export { parseFollowUp, buildFollowUpPayload, parseRemediation } from './runFollowUpPayload';
