import type { ToolDisplaySpec } from "../../../src/agents/tool-display-common.js";
import {
  formatToolDetailText,
  resolveToolDisplayText,
  type ToolDisplayConfig,
  type ToolDisplayParams,
  type ToolDisplayText,
} from "../../../src/agents/tool-display-resolve.js";
import type { IconName } from "./icons.ts";
import rawConfig from "./tool-display.json" with { type: "json" };

export type ToolDisplay = ToolDisplayText & { icon: IconName };

const TOOL_DISPLAY_CONFIG = rawConfig as ToolDisplayConfig<ToolDisplaySpec & { icon?: string }>;

function shortenHomeInString(input: string): string {
  if (!input) {
    return input;
  }

  // Browser-safe home shortening: avoid importing Node-only helpers (keeps Vite builds working in Docker/CI).
  const patterns = [
    { re: /^\/Users\/[^/]+(\/|$)/, replacement: "~$1" }, // macOS
    { re: /^\/home\/[^/]+(\/|$)/, replacement: "~$1" }, // Linux
    { re: /^C:\\Users\\[^\\]+(\\|$)/i, replacement: "~$1" }, // Windows
  ] as const;

  for (const pattern of patterns) {
    if (pattern.re.test(input)) {
      return input.replace(pattern.re, pattern.replacement);
    }
  }

  return input;
}

export function resolveToolDisplay(params: ToolDisplayParams): ToolDisplay {
  const { spec, text } = resolveToolDisplayText(params, {
    config: TOOL_DISPLAY_CONFIG,
    detailOptions: { mode: "first", coerce: { includeFalse: true, includeZero: true } },
    shortenHome: shortenHomeInString,
  });
  const icon = (spec?.icon ?? TOOL_DISPLAY_CONFIG.fallback?.icon ?? "puzzle") as IconName;
  return { ...text, icon };
}

export function formatToolDetail(display: ToolDisplay): string | undefined {
  return formatToolDetailText(display.detail);
}

export function formatToolSummary(display: ToolDisplay): string {
  const detail = formatToolDetail(display);
  return detail ? `${display.label}: ${detail}` : display.label;
}
