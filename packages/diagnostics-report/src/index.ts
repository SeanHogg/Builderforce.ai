export type { DiagnosticsContext, DiagnosticsHost, DiagnosticsSection, TitledDiagnosticsSection } from './types';
export {
  MAX_DETAIL_CHARS,
  capText,
  collapseRuns,
  environmentLines,
  line,
  windowRows,
  type CollapsedRun,
} from './primitives';
export { isChunkLoadError, isChunkLoadErrorMessage } from './chunkLoadError';
export { REPORT_BUDGET_CHARS, fitJson, jsonAppendix, withoutPath, type FitJsonOptions } from './jsonAppendix';
export {
  diagnosticsReport,
  diagnosticsSection,
  sectionLines,
  type DiagnosticsPayload,
  type DiagnosticsReportOptions,
} from './report';
