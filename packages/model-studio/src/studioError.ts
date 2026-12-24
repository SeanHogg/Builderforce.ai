/**
 * A Model Studio failure the person is told about, as a CODE, never an English sentence: the host
 * renders it through its catalogs (`modelStudio.errors.<code>`, `studioErrorText` in
 * `host/ModelStudioHost.tsx`), so every host (web, VS Code webview) shows it in the reader's
 * language. `detail` is a value the message interpolates (an HTTP status), never prose.
 *
 * A code crosses the training worker boundary as data (`TrainingWorkerResponse` `error.code`): an
 * Error's own fields do not survive `postMessage`, so the worker sends the code and the trainer
 * rebuilds the StudioError ({@link studioErrorFrom}).
 */

export const STUDIO_ERROR_CODES = [
  'noEvaluationDataset',
  'noTrainingJob',
  'artifactDownloadFailed',
  'datasetGenerationFailed',
  'trainingLogStreamFailed',
  'trainingNotebookFailed',
  'noTrainingText',
  'noTrainableSequences',
  'projectBlueprintFailed',
  'artifactTooLargeForBrowser',
  'artifactExportIncomplete',
  'artifactPartialFileRemains',
] as const;

export type StudioErrorCode = (typeof STUDIO_ERROR_CODES)[number];

export function isStudioErrorCode(code: unknown): code is StudioErrorCode {
  return typeof code === 'string' && (STUDIO_ERROR_CODES as readonly string[]).includes(code);
}

export class StudioError extends Error {
  readonly code: StudioErrorCode;
  readonly detail: string | number | undefined;

  constructor(code: StudioErrorCode, detail?: string | number) {
    // The message is machine-readable (logs, a job's stored error): the code and its detail.
    super(detail === undefined ? code : `${code} (${detail})`);
    this.name = 'StudioError';
    this.code = code;
    this.detail = detail;
  }
}

/** The StudioError a worker's `error` reply names by code, else a plain Error of its message. */
export function studioErrorFrom(reply: { message: string; code?: string }): Error {
  return isStudioErrorCode(reply.code) ? new StudioError(reply.code) : new Error(reply.message);
}
