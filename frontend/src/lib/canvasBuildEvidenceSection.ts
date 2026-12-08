import { capText, line } from './diagnosticsReport';
import type { CanvasBuildEvidence } from './canvasBuildEvidence';

/**
 * The "Build failures & preview gate" lines of the canvas diagnostics section.
 * PURE; bodies are diagnostic data and locale-independent, like the rest of the section.
 */
export function canvasBuildEvidenceLines(evidence: CanvasBuildEvidence | undefined): string[] {
  const failures = evidence?.failures ?? [];
  const gates = evidence?.gates ?? [];
  const out: string[] = ['-- Build failures & preview gate --'];
  if (!failures.length && !gates.length) return [...out, '  (no build failures or preview-gate decisions recorded)'];

  out.push(`Build failures (${failures.length}, newest last):`);
  if (!failures.length) out.push('  (none)');
  for (const failure of failures) {
    out.push(`  [${new Date(failure.at).toISOString()}] ${failure.command ?? '(unknown command)'} · exit ${failure.exitCode ?? 'n/a'} · workspace ${failure.workspaceId}`);
    out.push(failure.output ? '    output tail:' : '    output tail: (none captured)');
    if (failure.output) out.push(...failure.output.split('\n').map((row) => `      ${row}`));
    out.push(`    problems (${failure.problems.length}):`);
    for (const problem of failure.problems) {
      out.push(`      ${problem.severity} · ${problem.source}${problem.at ? ` · ${problem.at}` : ''} · ${capText(problem.message, 300)}`);
      if (problem.detail) out.push(...capText(problem.detail, 1000).split('\n').map((row) => `        ${row}`));
    }
  }

  out.push('', `Preview gate decisions (${gates.length}, newest last):`);
  if (!gates.length) out.push('  (none)');
  for (const gate of gates) {
    out.push(`  [${new Date(gate.at).toISOString()}] ${gate.allowed ? 'ALLOWED' : 'BLOCKED'} · gate ${gate.gateEnabled ? 'on' : 'off'} · ${gate.reason}`);
    out.push(`    ${line('buildFailuresSeen', gate.buildFailuresSeen)}`);
    out.push(`    checks seen: ${gate.checks.length ? gate.checks.map((c) => `${c.label}=${c.status}${c.detail ? ` (${capText(c.detail, 200)})` : ''}`).join('; ') : '(none)'}`);
  }
  return out;
}
