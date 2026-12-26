/**
 * The tool-call display shared by the CLI/channel summaries (`./tool-display.ts`) and the
 * control UI (`ui/src/ui/tool-display.ts`). Browser-safe: no Node imports.
 */
import {
  defaultTitle,
  normalizeToolName,
  normalizeVerb,
  resolveActionSpec,
  resolveDetailFromKeys,
  resolveExecDetail,
  resolveReadDetail,
  resolveWebFetchDetail,
  resolveWebSearchDetail,
  resolveWriteDetail,
  type ToolDisplaySpec,
} from "./tool-display-common.js";

export type ToolDisplayParams = {
  name?: string;
  args?: unknown;
  meta?: string;
};

export type ToolDisplayText = {
  name: string;
  title: string;
  label: string;
  verb?: string;
  detail?: string;
};

export type ToolDisplayConfig<TSpec extends ToolDisplaySpec> = {
  version?: number;
  fallback?: TSpec;
  tools?: Record<string, TSpec>;
};

function resolveKnownToolDetail(key: string, args: unknown): string | undefined {
  switch (key) {
    case "exec":
      return resolveExecDetail(args);
    case "read":
      return resolveReadDetail(args);
    case "write":
    case "edit":
    case "attach":
      return resolveWriteDetail(key, args);
    case "web_search":
      return resolveWebSearchDetail(args);
    case "web_fetch":
      return resolveWebFetchDetail(args);
    default:
      return undefined;
  }
}

function resolveFallbackVerb(key: string): string {
  if (key === "web_search") {
    return "search";
  }
  if (key === "web_fetch") {
    return "fetch";
  }
  return key.replace(/_/g, " ").replace(/\./g, " ");
}

/** Resolves a tool call's text, plus its config `spec` for the surface's own emoji or icon. */
export function resolveToolDisplayText<TSpec extends ToolDisplaySpec>(
  params: ToolDisplayParams,
  surface: {
    config: ToolDisplayConfig<TSpec>;
    /** How this surface renders the configured detail keys. */
    detailOptions: Parameters<typeof resolveDetailFromKeys>[2];
    shortenHome: (text: string) => string;
  },
): { spec: TSpec | undefined; text: ToolDisplayText } {
  const name = normalizeToolName(params.name);
  const key = name.toLowerCase();
  const spec: TSpec | undefined = surface.config.tools?.[key];
  const title = spec?.title ?? defaultTitle(name);
  const actionRaw =
    params.args && typeof params.args === "object"
      ? (params.args as Record<string, unknown>).action
      : undefined;
  const action = typeof actionRaw === "string" ? actionRaw.trim() : undefined;
  const actionSpec = resolveActionSpec(spec, action);
  const detailKeys =
    actionSpec?.detailKeys ?? spec?.detailKeys ?? surface.config.fallback?.detailKeys ?? [];
  const detail =
    resolveKnownToolDetail(key, params.args) ||
    resolveDetailFromKeys(params.args, detailKeys, surface.detailOptions) ||
    params.meta;

  return {
    spec,
    text: {
      name,
      title,
      label: spec?.label ?? title,
      verb: normalizeVerb(actionSpec?.label ?? action ?? resolveFallbackVerb(key)),
      detail: detail ? surface.shortenHome(detail) : undefined,
    },
  };
}

/** Rewrites a ` · `-joined detail as `with a, b`; any other detail is returned as is. */
export function formatToolDetailText(detail: string | undefined): string | undefined {
  if (!detail) {
    return undefined;
  }
  if (detail.includes(" · ")) {
    const compact = detail
      .split(" · ")
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .join(", ");
    return compact ? `with ${compact}` : undefined;
  }
  return detail;
}
