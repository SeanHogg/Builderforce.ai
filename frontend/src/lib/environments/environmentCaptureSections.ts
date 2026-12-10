/**
 * The workspace's own captures as sections of an environment's diagnostics report: what the preview raised at
 * runtime, what the build and the checks failed with, and the build evidence the canvas keeps. Nothing here
 * re-implements a capture — `buildDiagnostics` holds the failures, `canvasBuildEvidenceSection` words the evidence,
 * and `formatBuildFailure` words a failure; this only files them under the report's sections. Pure over its input.
 */
import { diagnosticsSection, type TitledDiagnosticsSection } from '@builderforce/diagnostics-report';
import { formatBuildFailure, type BuildFailure } from '@/lib/buildDiagnostics';
import type { CanvasBuildEvidence } from '@/lib/canvasBuildEvidence';
import { canvasBuildEvidenceLines, type BuildEvidenceLabels } from '@/lib/canvasBuildEvidenceSection';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';

/** The registry key of a run is its project id as text; the capture stores key on a numeric id or a `local:` key. */
export function workspaceIdOf(projectId: string): WorkspaceId | null {
  if (projectId.startsWith('local:') && projectId.length > 'local:'.length) return projectId as WorkspaceId;
  const id = Number(projectId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The build evidence of ONE workspace: the canvas keeps it for every workspace of the tab. */
export function evidenceOfWorkspace(evidence: CanvasBuildEvidence, projectId: string): CanvasBuildEvidence {
  return {
    failures: evidence.failures.filter((record) => String(record.workspaceId) === projectId),
    gates: evidence.gates.filter((record) => String(record.workspaceId) === projectId),
  };
}

export interface CaptureSectionTitles {
  previewErrors: (count: number) => string;
  buildFailures: (count: number) => string;
  buildEvidence: string;
  none: string;
}

export interface CaptureSectionsInput {
  failures: readonly BuildFailure[];
  evidence: CanvasBuildEvidence;
  titles: CaptureSectionTitles;
  /** The words of the build-evidence lines (the catalog's); absent ⇒ English. */
  evidenceLabels?: BuildEvidenceLabels;
}

const failureLines = (failures: readonly BuildFailure[]): string[] => failures.flatMap((failure) => [...formatBuildFailure(failure).split('\n'), '']).slice(0, -1);

export function captureSections({ failures, evidence, titles, evidenceLabels }: CaptureSectionsInput): TitledDiagnosticsSection[] {
  const runtime = failures.filter((failure) => failure.source === 'runtime');
  const build = failures.filter((failure) => failure.source === 'build');
  // The evidence provider opens with its own heading line; the section's title replaces it.
  const evidenceLines = canvasBuildEvidenceLines(evidence, evidenceLabels).slice(1);
  return [
    diagnosticsSection('previewErrors', titles.previewErrors(runtime.length), failureLines(runtime), titles.none),
    diagnosticsSection('buildFailures', titles.buildFailures(build.length), failureLines(build), titles.none),
    diagnosticsSection('buildEvidence', titles.buildEvidence, evidenceLines, titles.none),
  ];
}
