import { isTestSourcePath } from "@builderforce/code/parse";
import { extractFactsJob } from "../knowledge/review/extractPoolHost";
import type { KnowledgeRoot } from "../knowledge/knowledgeRoots";
import { symbolGrammarOptions } from "../workspace/workspaceSymbols";

/** A skipped case or one with no recognized assertion is evidence for review, never proof a behavior is untested. */
export async function scanTestCases(root: KnowledgeRoot, files: readonly { path: string; hash: string }[], limit: number) {
  let count = 0, unmeasured = 0;
  const details: string[] = [];
  const grammar = symbolGrammarOptions();
  for (const file of files) {
    if (!isTestSourcePath(file.path) && !/(^|\/)(test_[^/]+|[^/]+_test)\.py$/.test(file.path)) continue;
    try {
      const facts = await extractFactsJob({ rootId: root.rootId, rootPath: root.rootPath, path: file.path, hash: file.hash, ...grammar });
      const cases = facts?.testFacts?.tests;
      if (!cases?.length) { unmeasured++; continue; }
      for (const test of cases) {
        if (!test.modifier && test.assertions > 0) continue;
        count++;
        if (details.length < limit) details.push(`${file.path} · ${test.name} · ${test.modifier ?? "assertions=0"}`);
      }
    } catch {
      unmeasured++;
    }
  }
  return { count, unmeasured, details };
}
