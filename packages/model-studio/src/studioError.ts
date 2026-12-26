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
import { TenantRole, refusedRole } from '@builderforce/tenant-role';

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
  'artifactPathsConflict',
  'artifactFolderTaken',
  'artifactFileChanged',
  'artifactExportInProgress',
  'roleRequired',
] as const;

export type StudioErrorCode = (typeof STUDIO_ERROR_CODES)[number];

export function isStudioErrorCode(code: unknown): code is StudioErrorCode {
  return typeof code === 'string' && (STUDIO_ERROR_CODES as readonly string[]).includes(code);
}

/** The server answer a StudioError stands for (a streamed call's non-2xx): its status, and the body's own `code` and `details`. */
export interface StudioServerAnswer {
  status: number;
  code?: string;
  details?: unknown;
}

export class StudioError extends Error {
  readonly code: StudioErrorCode;
  readonly detail: string | number | undefined;
  /** The HTTP status of the server answer this error stands for, when it stands for one. */
  readonly status: number | undefined;
  /** The server's own machine-readable `code` (e.g. `role_required`), read from the answer's body. */
  readonly serverCode: string | undefined;
  /** The server's own `details` (a role refusal's `requiredRole`), read from the answer's body. */
  readonly serverDetails: unknown;

  constructor(code: StudioErrorCode, detail?: string | number, server?: StudioServerAnswer) {
    // The message is machine-readable (logs, a job's stored error): the code and its detail.
    super(detail === undefined ? code : `${code} (${detail})`);
    this.name = 'StudioError';
    this.code = code;
    this.detail = detail;
    this.status = server?.status;
    this.serverCode = server?.code;
    this.serverDetails = server?.details;
  }
}

/**
 * The catalog key a code reads from, where it is not `modelStudio.errors.<code>`: a message the
 * app already words once is reused, never spelled a second time (data, not a branch per code).
 */
const STUDIO_ERROR_KEYS: Partial<Record<StudioErrorCode, string>> = {
  roleRequired: 'common.requiresDeveloperRole',
};

/** The catalog key `error` is told through. */
export function studioErrorKey(error: StudioError): string {
  return STUDIO_ERROR_KEYS[error.code] ?? `modelStudio.errors.${error.code}`;
}

/**
 * The role the server's refusal names, read through THE shared matcher (`refusedRole`,
 * `@builderforce/tenant-role`): a 403 with `code: 'role_required'` and `details.requiredRole`.
 * A thrown transport error carries the body's fields as `code`/`details`; a {@link StudioError}
 * carries them as `serverCode`/`serverDetails`. A 403 naming no code, or another code (a
 * governance refusal), is not a role refusal.
 */
function serverRefusedRole(error: unknown): TenantRole | null {
  if (error instanceof StudioError) return refusedRole(error.status, error.serverCode, error.serverDetails);
  const e = error as { status?: unknown; code?: unknown; details?: unknown } | null | undefined;
  return refusedRole(e?.status, e?.code, e?.details);
}

/**
 * `work`, with the server's Developer-role refusal (a Viewer asking for a Developer action) as
 * {@link StudioError} `roleRequired`, so every host shows its localized Developer sentence instead
 * of the server's raw words. A refusal naming another role, and anything else, rethrows as is —
 * the host's transport words those itself.
 */
export async function refusingRole<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (serverRefusedRole(error) === TenantRole.DEVELOPER) throw Object.assign(new StudioError('roleRequired'), { cause: error });
    throw error;
  }
}

/** Is this the Studio's `roleRequired` — the refusal a surface words as the app's one role sentence? */
export function isRoleRequiredError(error: unknown): boolean {
  return error instanceof StudioError && error.code === 'roleRequired';
}

/**
 * A streamed call's non-2xx answer as `code`, carrying the status and the server's own code and
 * details (`serverCode`/`serverDetails`, read from a JSON body) so {@link refusingRole} reads it
 * like a thrown transport error.
 */
export async function streamFailure(code: StudioErrorCode, res: Response): Promise<StudioError> {
  const body = await readJsonBody(res);
  return new StudioError(code, res.status, {
    status: res.status,
    code: typeof body?.code === 'string' ? body.code : undefined,
    details: body?.details,
  });
}

async function readJsonBody(res: Response): Promise<{ code?: unknown; details?: unknown } | null> {
  try {
    return await res.clone().json() as { code?: unknown; details?: unknown } | null;
  } catch {
    // error-logging: a non-JSON body (an HTML error page) names no server code; the StudioError still carries the status.
    return null;
  }
}

/** The StudioError a worker's `error` reply names by code, else a plain Error of its message. */
export function studioErrorFrom(reply: { message: string; code?: string }): Error {
  return isStudioErrorCode(reply.code) ? new StudioError(reply.code) : new Error(reply.message);
}
