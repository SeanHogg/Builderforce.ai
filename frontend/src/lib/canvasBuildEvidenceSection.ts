import { capText, line } from '@builderforce/diagnostics-report';
import type { CanvasBuildEvidence } from './canvasBuildEvidence';

/**
 * The words of the "Build failures & preview gate" lines. They come from the CALLER (read from the
 * `buildEvidenceReport` catalog namespace by {@link buildEvidenceLabelsFrom}), so the report speaks the
 * reader's language; this module holds none. `{name}` placeholders are filled by {@link fillLabel}.
 * What stays untranslated is DATA: commands, exit codes, problem sources and messages, gate reasons.
 */
export interface BuildEvidenceLabels {
  /** Section heading, without the `-- --` rule. */
  title: string;
  /** Said when neither a failure nor a gate decision was recorded. */
  nothingRecorded: string;
  none: string;
  /** `{count}` */
  failuresHeading: string;
  unknownCommand: string;
  /** `{code}` */
  exit: string;
  exitUnknown: string;
  /** `{id}` */
  workspace: string;
  outputTail: string;
  outputTailNone: string;
  /** `{count}` */
  problems: string;
  /** `{count}` */
  gatesHeading: string;
  allowed: string;
  blocked: string;
  gateOn: string;
  gateOff: string;
  buildFailuresSeen: string;
  checksSeen: string;
}

/** The label keys, so a catalog reader and the catalog's tests iterate ONE list. */
export const BUILD_EVIDENCE_LABEL_KEYS = [
  'title', 'nothingRecorded', 'none', 'failuresHeading', 'unknownCommand', 'exit', 'exitUnknown', 'workspace',
  'outputTail', 'outputTailNone', 'problems', 'gatesHeading', 'allowed', 'blocked', 'gateOn', 'gateOff',
  'buildFailuresSeen', 'checksSeen',
] as const satisfies ReadonlyArray<keyof BuildEvidenceLabels>;

/** The labels, each read by key from `text` (`buildEvidenceReport.<key>`; raw, so placeholders survive). */
export function buildEvidenceLabelsFrom(text: (key: keyof BuildEvidenceLabels) => string): BuildEvidenceLabels {
  const labels = {} as BuildEvidenceLabels;
  for (const key of BUILD_EVIDENCE_LABEL_KEYS) labels[key] = text(key);
  return labels;
}

/**
 * English labels for a caller that has no catalog (a unit test, a headless export). Identical to the `en`
 * catalog's `buildEvidenceReport` namespace — a test holds the two together.
 */
export const ENGLISH_BUILD_EVIDENCE_LABELS: BuildEvidenceLabels = {
  title: 'Build failures & preview gate',
  nothingRecorded: 'no build failures or preview-gate decisions recorded',
  none: 'none',
  failuresHeading: 'Build failures ({count}, newest last):',
  unknownCommand: 'unknown command',
  exit: 'exit {code}',
  exitUnknown: 'exit n/a',
  workspace: 'workspace {id}',
  outputTail: 'output tail:',
  outputTailNone: 'output tail: (none captured)',
  problems: 'problems ({count}):',
  gatesHeading: 'Preview gate decisions ({count}, newest last):',
  allowed: 'ALLOWED',
  blocked: 'BLOCKED',
  gateOn: 'gate on',
  gateOff: 'gate off',
  buildFailuresSeen: 'buildFailuresSeen',
  checksSeen: 'checks seen',
};

/** A label with its `{name}` placeholders filled. */
export function fillLabel(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

/**
 * The "Build failures & preview gate" lines of the canvas diagnostics section.
 * PURE; the words come from `labels`, the bodies are diagnostic data.
 */
export function canvasBuildEvidenceLines(
  evidence: CanvasBuildEvidence | undefined,
  labels: BuildEvidenceLabels = ENGLISH_BUILD_EVIDENCE_LABELS,
): string[] {
  const failures = evidence?.failures ?? [];
  const gates = evidence?.gates ?? [];
  const out: string[] = [`-- ${labels.title} --`];
  if (!failures.length && !gates.length) return [...out, `  (${labels.nothingRecorded})`];

  out.push(fillLabel(labels.failuresHeading, { count: failures.length }));
  if (!failures.length) out.push(`  (${labels.none})`);
  for (const failure of failures) {
    const exit = failure.exitCode == null ? labels.exitUnknown : fillLabel(labels.exit, { code: failure.exitCode });
    out.push(`  [${new Date(failure.at).toISOString()}] ${failure.command ?? `(${labels.unknownCommand})`} · ${exit} · ${fillLabel(labels.workspace, { id: failure.workspaceId })}`);
    out.push(failure.output ? `    ${labels.outputTail}` : `    ${labels.outputTailNone}`);
    if (failure.output) out.push(...failure.output.split('\n').map((row) => `      ${row}`));
    out.push(`    ${fillLabel(labels.problems, { count: failure.problems.length })}`);
    for (const problem of failure.problems) {
      out.push(`      ${problem.severity} · ${problem.source}${problem.at ? ` · ${problem.at}` : ''} · ${capText(problem.message, 300)}`);
      if (problem.detail) out.push(...capText(problem.detail, 1000).split('\n').map((row) => `        ${row}`));
    }
  }

  out.push('', fillLabel(labels.gatesHeading, { count: gates.length }));
  if (!gates.length) out.push(`  (${labels.none})`);
  for (const gate of gates) {
    out.push(`  [${new Date(gate.at).toISOString()}] ${gate.allowed ? labels.allowed : labels.blocked} · ${gate.gateEnabled ? labels.gateOn : labels.gateOff} · ${gate.reason}`);
    out.push(`    ${line(labels.buildFailuresSeen, gate.buildFailuresSeen)}`);
    out.push(`    ${labels.checksSeen}: ${gate.checks.length ? gate.checks.map((c) => `${c.label}=${c.status}${c.detail ? ` (${capText(c.detail, 200)})` : ''}`).join('; ') : `(${labels.none})`}`);
  }
  return out;
}
