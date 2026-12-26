import { redactToolDetail } from "../logging/redact.js";
import { shortenHomeInString } from "../utils.js";
import { formatDetailKey, type ToolDisplaySpec } from "./tool-display-common.js";
import {
  formatToolDetailText,
  resolveToolDisplayText,
  type ToolDisplayConfig,
  type ToolDisplayParams,
  type ToolDisplayText,
} from "./tool-display-resolve.js";
import TOOL_DISPLAY_JSON from "./tool-display.json" with { type: "json" };

export type ToolDisplay = ToolDisplayText & { emoji: string };

const TOOL_DISPLAY_CONFIG = TOOL_DISPLAY_JSON as ToolDisplayConfig<
  ToolDisplaySpec & { emoji?: string }
>;
const DETAIL_LABEL_OVERRIDES: Record<string, string> = {
  agentId: "agent",
  sessionKey: "session",
  targetId: "target",
  targetUrl: "url",
  nodeId: "node",
  requestId: "request",
  messageId: "message",
  threadId: "thread",
  channelId: "channel",
  guildId: "guild",
  userId: "user",
  runTimeoutSeconds: "timeout",
  timeoutSeconds: "timeout",
  includeTools: "tools",
  pollQuestion: "poll",
  maxChars: "max chars",
};
const MAX_DETAIL_ENTRIES = 8;

export function resolveToolDisplay(params: ToolDisplayParams): ToolDisplay {
  const { spec, text } = resolveToolDisplayText(params, {
    config: TOOL_DISPLAY_CONFIG,
    detailOptions: {
      mode: "summary",
      maxEntries: MAX_DETAIL_ENTRIES,
      formatKey: (raw) => formatDetailKey(raw, DETAIL_LABEL_OVERRIDES),
    },
    shortenHome: shortenHomeInString,
  });
  return { ...text, emoji: spec?.emoji ?? TOOL_DISPLAY_CONFIG.fallback?.emoji ?? "🧩" };
}

export function formatToolDetail(display: ToolDisplay): string | undefined {
  return formatToolDetailText(display.detail ? redactToolDetail(display.detail) : undefined);
}

export function formatToolSummary(display: ToolDisplay): string {
  const detail = formatToolDetail(display);
  return detail
    ? `${display.emoji} ${display.label}: ${detail}`
    : `${display.emoji} ${display.label}`;
}
