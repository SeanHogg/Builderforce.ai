import { compareSource, supportsPerformancePath } from "@builderforce/agent-tools";
import type { RunState } from "../../contract.js";
import type { PolicyContext } from "../hooks.js";

// Keep a bounded, run-local baseline from complete reads. Never serialize source
// into checkpoints or telemetry. No extra I/O on a read or an unchanged run.
type Review = { originals: Map<string,string>; prompted: boolean; done: boolean };
const reviews = new WeakMap<RunState,Review>();

export function rememberPerformanceRead(state: RunState, result: Record<string,unknown>) {
  if (Array.isArray(result.files)) {
    for (const file of result.files.slice(0,8)) if (file && typeof file === "object") rememberOne(state,file);
  } else rememberOne(state,result);
}

function rememberOne(state: RunState, file: Record<string,unknown>) {
  const { path, content } = file;
  if (!file.ok || file.truncated || file.offset !== 1 || typeof path !== "string" || !supportsPerformancePath(path)
    || typeof content !== "string" || content.length > 64000 || state.writtenPaths.includes(path)) return;
  const review = reviews.get(state) ?? { originals: new Map<string,string>(), prompted: false, done: false };
  if (review.originals.size >= 4 || review.originals.has(path) || review.done) return;
  review.originals.set(path,content);
  reviews.set(state,review);
}

export async function performanceRepair(ctx: PolicyContext): Promise<string | null> {
  const review = reviews.get(ctx.state);
  if (!review || review.done) return null;
  const caps = ctx.ports.capabilities;
  if (!caps?.repoRead || !caps.capabilities.has("static-check") || !caps.capabilities.has("repo.read")) return null;
  const notes: string[] = [];
  for (const [path,before] of review.originals) {
    if (!ctx.state.writtenPaths.includes(path)) continue;
    try {
      const current = await caps.repoRead.readFile(path);
      if (!current.ok || current.truncated || typeof current.content !== "string" || current.content === before) continue;
      const report = await compareSource(current.content,before,path,"auto",caps.sourceTreeParse);
      if (report.status === "unmeasured") continue;
      for (const finding of report.added ?? []) {
        if (notes.length < 3 && ["repeated-scan","query-in-loop","queue","cross-join","leading-wildcard","predicate-function"].includes(finding.rule))
          notes.push(JSON.stringify(path) + " line " + finding.line + " " + finding.rule + ". " + finding.advice);
      }
    } catch {
      console.warn("[performance] source comparison failed, omitting this file from the finish review");
    }
  }
  if (!notes.length || review.prompted) {
    review.done = true;
    review.originals.clear();
    return null;
  }
  review.prompted = true;
  return "Review possible new performance issues before finishing. Fix and verify when safe or explain the tradeoff. These are static estimates.\n" + notes.join("\n");
}
