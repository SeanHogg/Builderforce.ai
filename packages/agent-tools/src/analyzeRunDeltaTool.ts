import { defineTool } from "./tool.js";
import type { SourceTreeParse } from "./treePerformance.js";
import { toolOutputCap } from "@builderforce/tool-output-policy";

interface FileChange {
  path: string;
  before: string | null;
  after: string | null;
}

/** Load the static engine only when a validated request reaches it. */
export async function compareRunFiles(files: readonly FileChange[], signal?: AbortSignal) {
  const { staticFileDelta } = await import("./run-delta/staticSession.js");
  return staticFileDelta(files, { signal });
}
export type RunDeltaPort = typeof compareRunFiles;

const maxFiles = 100;
const maxChars = 1_000_000;
const maxPath = 1024;
const side = { anyOf: [{ type: "string", maxLength: maxChars }, { type: "null" }] };

function changesOf(value: unknown): FileChange[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > maxFiles) return;
  const seen = new Set<string>();
  const files: FileChange[] = [];
  let size = 0;
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item) || Object.keys(item).length !== 3) return;
    const { path, before, after } = item;
    if (typeof path !== "string" || !path.trim() || path.length > maxPath || /[\0\r\n]|^[A-Za-z]:/.test(path)) return;
    const key = path.replaceAll("\\", "/");
    if (seen.has(key) || key.split("/").some(part => !part || part === "." || part === "..")) return;
    if ((before !== null && typeof before !== "string") || (after !== null && typeof after !== "string")) return;
    if (before === null && after === null) return;
    size += (before?.length ?? 0) + (after?.length ?? 0);
    if (size > maxChars) return;
    seen.add(key);
    files.push({ path: key, before, after });
  }
  return files;
}

/** Keep structural estimates separate from the shared engine's measured verdicts. */
async function sourceChanges(files: readonly FileChange[], parse?: SourceTreeParse, signal?: AbortSignal) {
  const { compareSource } = await import("./sourcePerformance.js");
  const rows = [];
  for (const { path, before, after } of files) {
    signal?.throwIfAborted();
    if (before === after) continue;
    try {
      const report = await compareSource(after ?? "", before ?? "", path, "auto", parse);
      const { status, engine, added, truncated } = report;
      rows.push({ path, status, engine, added, truncated, ...("reason" in report ? { reason: report.reason } : {}) });
    } catch {
      rows.push({ path, status: "unmeasured", reason: "parser-or-size-limit" });
    }
  }
  return rows;
}

const name = "analyze_run_delta";
const cap = toolOutputCap(name);

/** Preserve a usable verdict even when the host's generic text cut would break JSON. */
function deliver(delta: Awaited<ReturnType<RunDeltaPort>>, sourcePerformance: Awaited<ReturnType<typeof sourceChanges>> | undefined, offset?: number) {
  const full = { ok: true, scope: "static", delta, ...(sourcePerformance ? { sourcePerformance } : {}) };
  const json = JSON.stringify(full);
  if (offset !== undefined) {
    if (offset >= json.length) return { data: { ok: false, status: "invalid", error: "Offset beyond report." }, isError: true as const };
    // Account for quotes and backslashes when the transport encodes this page.
    let end = Math.min(json.length, offset + cap - 256);
    while (JSON.stringify(json.slice(offset, end)).length > cap - 256) end = offset + Math.floor((end - offset) / 2);
    return { data: { ok: true, digest: delta.digest, offset, json: json.slice(offset, end), nextOffset: end < json.length ? end : null } };
  }
  if (json.length <= cap) return { data: full };
  const dimensions = delta.dimensions.map(({ id, verdict, findings, metrics }) => ({
    id, verdict, findingCount: findings.length, metricCount: metrics.length,
    findings: findings.slice(0, 4).map(({ ruleId, severity, lineage }) => ({ ruleId, severity, lineage })),
  }));
  const overview = {
    ...full, overview: true, nextOffset: 0, totalChars: json.length,
    delta: { digest: delta.digest, headline: delta.headline, impact: delta.impact, dimensions },
  };
  if (JSON.stringify(overview).length <= cap) return { data: overview };
  return { data: {
    ok: true, scope: "static", overview: true, nextOffset: 0, totalChars: json.length,
    delta: { digest: delta.digest, headline: delta.headline, changedFileCount: delta.impact.changedFiles.length,
      dimensions: dimensions.map(({ id, verdict, findingCount, metricCount }) => ({ id, verdict, findingCount, metricCount })) },
  } };
}

export const analyzeRunDeltaTool = defineTool({
  name,
  workspace: { batch: 'input' },
  requires: ["source.compare"],
  description: "Compare before and after source text across all static Run Delta dimensions. Returns verdicts, metrics, introduced, changed, persisting and resolved findings, and impact. Supply unique repository-relative paths. Use null for an absent file and an empty string for an empty file. Runs no commands or external analyzers. Maximum 100 files and 1,000,000 total source characters.",
  parameters: {
    type: "object",
    required: ["files"],
    properties: {
      offset: {
        type: "integer", minimum: 0,
        description: "For an overview, resend identical inputs with offset 0. Follow nextOffset until null and concatenate json fragments for the full comparison.",
      },
      includeSourcePerformance: {
        type: "boolean",
        description: "Also report newly added source complexity and allocation risks by file. Structural estimates only. A side over 64,000 characters or missing parser reports unmeasured.",
      },
      files: {
        type: "array", minItems: 1, maxItems: maxFiles,
        items: {
          type: "object", required: ["path", "before", "after"], additionalProperties: false,
          properties: { path: { type: "string", minLength: 1, maxLength: maxPath }, before: side, after: side },
        },
      },
    },
  },
  async execute(args, ctx) {
    const offset = args.offset;
    if (offset !== undefined && (typeof offset !== "number" || !Number.isSafeInteger(offset) || offset < 0)) {
      return { data: { ok: false, status: "invalid", error: "Expected a non-negative integer offset." }, isError: true };
    }
    const files = Object.keys(args).every(key => key === "files" || key === "includeSourcePerformance" || key === "offset")
      && (args.includeSourcePerformance === undefined || typeof args.includeSourcePerformance === "boolean")
      && changesOf(args.files);
    if (!files) return { data: { ok: false, status: "invalid", error: "Supply unique relative paths and both source snapshots within the tool limits." }, isError: true };
    ctx.signal?.throwIfAborted();
    try {
      const delta = await (ctx.runDelta ?? compareRunFiles)(files, ctx.signal);
      const sourcePerformance = args.includeSourcePerformance
        ? await sourceChanges(files, ctx.caps.sourceTreeParse, ctx.signal) : undefined;
      return deliver(delta, sourcePerformance, offset);
    } catch {
      ctx.signal?.throwIfAborted();
      return { data: { ok: false, status: "failed", error: "Run Delta could not compare the supplied files." }, isError: true };
    }
  },
});
