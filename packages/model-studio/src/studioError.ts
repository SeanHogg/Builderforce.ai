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
  'artifactDigestMismatch',
  'artifactPathUnsafe',
  'roleRequired',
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

/**
 * The catalog key a code reads from, where it is not `modelStudio.errors.<code>`: a message the
 * app already words once is reused, never spelled a second time (data, not a branch per code).
 */
export const STUDIO_ERROR_KEYS: Partial<Record<StudioErrorCode, string>> = {
  roleRequired: 'common.requiresDeveloperRole',
};

/** The catalog key `error` is told through. */
export function studioErrorKey(error: StudioError): string {
  return STUDIO_ERROR_KEYS[error.code] ?? `modelStudio.errors.${error.code}`;
}

/**
 * `work`, with the server's role refusal (HTTP 403 — a Viewer asking for a Developer action) as
 * {@link StudioError} `roleRequired`, so every host shows its localized sentence instead of the
 * server's raw words. Both hosts' transports throw an error carrying `status`; anything else rethrows as is.
 */
export async function refusingRole<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if ((error as { status?: unknown } | null)?.status === 403) throw Object.assign(new StudioError('roleRequired'), { cause: error });
    throw error;
  }
}

/** The StudioError a worker's `error` reply names by code, else a plain Error of its message. */
export function studioErrorFrom(reply: { message: string; code?: string }): Error {
  return isStudioErrorCode(reply.code) ? new StudioError(reply.code) : new Error(reply.message);
}
