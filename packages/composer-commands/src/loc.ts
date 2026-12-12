/**
 * `/loc [path]` — how big the code is, measured deterministically on this machine (no model call): production code
 * lines, test lines, god files, the largest files, the per-top-folder table and, when the repository stores a
 * baseline (`scripts/code-size.baseline.json`), the change since. The counting is `measureCodeSize` (the
 * `measure_code_size` tool's core); this file only picks the folder, asks and words the answer.
 */
import type { ComposerCommandExecutor, ComposerReply } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { diffCodeSize, parseCodeSizeBaseline, CODE_SIZE_BASELINE_PATH, type CodeSizeSummary } from "@builderforce/code/measure";
import type { ComposerCommandText, LocLabels } from "./labels";
import { inFolder, type ComposerWorkspacePort } from "./workspacePort";

/** What `/loc` reads of a measurement (the `measure_code_size` core's `CodeSizeMeasurement` satisfies it). */
export interface LocMeasurement {
  summary: CodeSizeSummary;
  /** More measured files exist than the cap: the summary covers the first ones. */
  truncated: boolean;
  /** Files that could not be read. */
  skipped: readonly unknown[];
}

/** How many of the largest files the reply lists. */
export const LOC_TOP_FILES = 10;
/** How many top folders the table lists. */
export const LOC_TOP_DIRS = 12;

/** The sentences `/loc` words (a host's full `ComposerCommandText` satisfies it). */
export type LocText = LocLabels & Pick<ComposerCommandText, "pickFolder" | "noFolderChosen">;

export interface LocDeps {
  port: ComposerWorkspacePort;
  text: LocText;
  /** Measure one folder's tracked code (`scope` is repo-relative). */
  measure(root: string, scope: string): Promise<LocMeasurement | { error: string }>;
  /** A failure the reply survives (a baseline that cannot be read or parsed). */
  report(message: string): void;
}

const fmt = (n: number): string => n.toLocaleString("en-US");
const signed = (n: number): string => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`;

async function baselineLines(deps: LocDeps, root: string, summary: CodeSizeSummary): Promise<string[]> {
  const file = inFolder({ name: "", path: root }, CODE_SIZE_BASELINE_PATH);
  let raw: string | undefined;
  try {
    raw = await deps.port.readText(file);
  } catch (error) {
    deps.report(`[loc] could not read ${file}: ${String(error)}`);
    return [];
  }
  if (raw === undefined) return [];
  const baseline = parseCodeSizeBaseline(raw);
  if (!baseline) {
    deps.report(`[loc] ${file} is not a code-size baseline`);
    return [];
  }
  const d = diffCodeSize(baseline.summary, summary);
  return [deps.text.locBaseline(baseline.measuredAt, baseline.commit), deps.text.locDelta(signed(d.codeLines), `${d.percent > 0 ? "+" : d.percent < 0 ? "−" : ""}${Math.abs(d.percent)}%`, signed(d.testCodeLines), signed(d.godFiles))];
}

export function locExecutor(deps: LocDeps): ComposerCommandExecutor {
  return async (args): Promise<ComposerReply> => {
    const { text } = deps;
    const folder = deps.port.folders().length === 1 ? deps.port.folders()[0] : await deps.port.pickFolder(text.pickFolder);
    if (!folder) return { kind: "text", tone: "info", lines: [text.noFolderChosen] };
    const scope = typeof args.path === "string" && args.path !== "" ? args.path.replace(/\\/g, "/").replace(/\/+$/, "") || "." : ".";
    const measured = await deps.measure(folder.path, scope);
    if ("error" in measured) return { kind: "text", tone: "error", lines: [text.locFailed(measured.error)] };
    const { summary } = measured;
    const lines = [
      text.locTotals(fmt(summary.codeLines), fmt(summary.testCodeLines), fmt(summary.godFiles), fmt(summary.files)),
      ...(measured.truncated ? [text.locTruncated(fmt(summary.files))] : []),
      ...(measured.skipped.length > 0 ? [text.locSkipped(fmt(measured.skipped.length))] : []),
      text.locLargest,
      ...summary.largest.slice(0, LOC_TOP_FILES).map((f) => `${String(f.physicalLines).padStart(6)}  ${f.path}`),
      text.locByFolder,
      ...Object.entries(summary.byTopDir)
        .sort((a, b) => b[1].code - a[1].code)
        .slice(0, LOC_TOP_DIRS)
        .map(([dir, n]) => `${dir.padEnd(24)} ${fmt(n.code).padStart(10)} ${fmt(n.test).padStart(10)}`),
      // The whole-repository baseline compares with a whole-repository measurement only.
      ...(scope === "." && !measured.truncated ? await baselineLines(deps, folder.path, summary) : []),
    ];
    return { kind: "text", tone: "info", lines };
  };
}
