import type { SessionModeState } from "@agentclientprotocol/sdk";
import { RequestError } from "@agentclientprotocol/sdk";
import { listThinkingLevels, normalizeThinkLevel, type ThinkLevel } from "../auto-reply/thinking.js";

/** ACP session modes are the Gateway thinking levels. */
export function buildSessionModes(current?: string | null): SessionModeState {
  return {
    availableModes: listThinkingLevels().map((id) => ({ id, name: id })),
    currentModeId: normalizeThinkLevel(current) ?? "off",
  };
}

export function parseModeId(modeId: string): ThinkLevel {
  const level = normalizeThinkLevel(modeId);
  if (!level) {
    throw RequestError.invalidParams(undefined, `Unknown session mode: ${modeId}`);
  }
  return level;
}
