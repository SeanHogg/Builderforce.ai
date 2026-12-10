import { capText } from '@builderforce/diagnostics-report';

/**
 * The Creation Canvas facts that feed the canvas SURFACE SECTION of the one shared
 * diagnostics report (see `canvasDiagnosticsSection`).
 *
 * PRD 51 "One diagnostics report": the verdict, likely cause, run summary, trace and
 * transcript come from the shared builders (`gatherChatDiagnostics`, `buildBrainTriageReport`).
 * This module keeps only what the shared builders cannot know — the board's objects.
 *
 * ── WHY OBJECTS ARE REPORTED INDIVIDUALLY ───────────────────────────────────
 * A user reported that a canvas workflow showed four configured stages, that Run
 * did nothing twice, and that the inspector listed two DELIVERED outputs. Every
 * one of those facts was knowable from canvas state, but the report only said
 * `objectKinds: chat:1, workflow:1` — true, useless, and consistent with a working
 * canvas. The workflow had ZERO authored steps, was linked to no runnable
 * definition, and both "delivered" outputs came from provider `browser-draft` — a
 * local simulation. A report earns its place only by being able to DISAGREE with
 * the screen, so objects and provider-attributed deliverables are reported here.
 *
 * PURE. Bodies are English; a caller that localizes a section supplies that section's labels.
 */

/** One canvas object, as the section receives it. Summarizing lives HERE so every
 *  caller reports the same fields rather than each deciding what matters. */
export interface CreationCanvasDiagnosticsObject {
  id: string;
  data: Record<string, unknown>;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** What one authored workflow step CALLS — the field whose absence made an empty
 *  workflow indistinguishable from a configured one. */
function stepSummary(step: unknown, index: number): string {
  const record = typeof step === 'string' ? { title: step } : asRecord(step);
  const title = str(record.title) || str(record.name) || `step ${index + 1}`;
  const connector = str(record.connector);
  const call = connector
    ? `${connector}.${str(record.action) || str(record.actionKey) || '(no action)'}`
    : str(record.prompt) || str(record.model) ? `llm:${str(record.model) || str(record.provider) || 'default'}`
    : str(record.role) ? `agent:${str(record.role)}`
    : '(no action)';
  const status = str(record.status);
  return `${index + 1}. ${title} → ${call}${status ? ` [${status}]` : ''}`;
}

/** Per-kind lines that decide whether THIS object can do what its card implies. */
function objectDetailLines(data: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (data.kind === 'workflow') {
    const steps = Array.isArray(data.steps) ? data.steps : [];
    const resourceId = str(data.resourceId);
    const linked = resourceId.startsWith('workflow:');
    out.push(`    authoredSteps: ${steps.length}`);
    // The decisive line: a workflow with no linked definition CANNOT run,
    // whatever its status chip says.
    out.push(`    runnable: ${linked && data.workflowExecutable !== false ? 'yes' : 'no'} (definition ${linked ? resourceId.slice('workflow:'.length) : 'not linked'})`);
    for (const [i, step] of steps.slice(0, 12).entries()) out.push(`      ${stepSummary(step, i)}`);
    if (steps.length > 12) out.push(`      … +${steps.length - 12} more steps`);
    if (str(data.workflowRunId)) out.push(`    lastRun: ${str(data.workflowRunId)} (${str(data.workflowRunStatus) || 'unknown'})`);
  }
  return out;
}

/** Count of objects per `data.kind`, e.g. `chat:1, workflow:2`, sorted by kind. */
export function canvasObjectKindSummary(objects: readonly CreationCanvasDiagnosticsObject[]): string {
  const kinds = objects.reduce<Record<string, number>>((acc, object) => {
    const kind = str(object.data.kind) || 'unknown';
    acc[kind] = (acc[kind] ?? 0) + 1;
    return acc;
  }, {});
  return Object.entries(kinds).sort(([a], [b]) => a.localeCompare(b)).map(([kind, count]) => `${kind}:${count}`).join(', ');
}

/** One row per object (plus per-kind detail lines) with the fields that decide whether it can act. */
export function canvasObjectLines(objects: readonly CreationCanvasDiagnosticsObject[]): string[] {
  return objects.flatMap((object) => {
    const data = object.data;
    const resourceId = str(data.resourceId);
    return [
      `  ${object.id} · ${str(data.kind) || 'unknown'} · "${capText(str(data.title) || '(untitled)', 80)}" · status=${str(data.status) || '(none)'}${resourceId ? ` · resource=${resourceId}` : ' · resource=(none)'}`,
      ...objectDetailLines(data),
    ];
  });
}

/**
 * Every deliverable on the board, flattened with the PROVIDER that produced it.
 *
 * Provider is the field that separates "an execution reported success" from "the
 * browser wrote the word delivered". Reporting the status without it is how two
 * `workflow-run · delivered` rows could describe a workflow that never ran.
 */
export function canvasDeliverableLines(objects: readonly CreationCanvasDiagnosticsObject[]): string[] {
  const rows: string[] = [];
  for (const object of objects) {
    const deliverables = Array.isArray(object.data.deliverables) ? object.data.deliverables : [];
    for (const raw of deliverables.slice(0, 10)) {
      const d = asRecord(raw);
      const validation = asRecord(d.validation);
      rows.push([
        `[${str(d.createdAt) || '(no stamp)'}] ${object.id}`,
        `${str(d.artifactKind) || '(kind?)'} · ${str(d.status) || '(status?)'}`,
        `provider=${str(d.provider) || '(none)'}`,
        str(d.resourceRef) ? `ref=${str(d.resourceRef)}` : 'ref=(none)',
        str(validation.status) ? `validation=${str(validation.status)}` : 'validation=(none)',
        str(d.error) ? `error=${capText(str(d.error), 200)}` : '',
      ].filter(Boolean).join(' | '));
    }
  }
  return rows;
}
