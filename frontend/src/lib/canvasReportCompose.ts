import { diagnosticsReport, type DiagnosticsSection } from '@builderforce/diagnostics-report';

/**
 * The Creation Canvas report as SECTIONS rendered by the one builder: the shared chat
 * diagnostics, the conversation's triage report (already text), then the canvas surface
 * lines, each block separated by one blank line.
 */
export function composeCanvasReport(parts: {
  chat: DiagnosticsSection;
  triage: string;
  canvasLines: readonly string[];
}): string {
  const sections: DiagnosticsSection[] = [
    parts.chat,
    { id: 'triage', lines: ['', parts.triage] },
    { id: 'canvas-surface', lines: ['', ...parts.canvasLines] },
  ];
  return diagnosticsReport(null, sections);
}
