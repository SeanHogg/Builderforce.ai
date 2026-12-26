import {
  buildAgentMediaPayload,
  type AgentMediaPayload,
} from "@seanhogg/builderforce-agents/plugin-sdk";

export function buildMSTeamsMediaPayload(
  mediaList: Array<{ path: string; contentType?: string }>,
): AgentMediaPayload {
  return buildAgentMediaPayload(mediaList, { alignMediaTypes: true });
}
