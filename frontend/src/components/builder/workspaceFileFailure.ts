import { ApiRequestError } from '@/lib/apiClient';
import { ApiTransportError } from '@/lib/errors/transportFailure';
import { recordedFailure } from '@/lib/reportError';

/**
 * The error a workspace-file failure is reported with: only its `name`. The stores' messages carry the user's file
 * path (`File not found: <path>`), and the report goes to the product Quality ingest, which must never receive one.
 * A request failure the HTTP client already surfaced passes through untouched, so `recordedFailure` still skips it.
 */
export function pathFreeError(caught: unknown): unknown {
  if (caught instanceof ApiRequestError || caught instanceof ApiTransportError) return caught;
  const name = caught instanceof Error && caught.name ? caught.name : 'Error';
  const error = new Error(name);
  error.name = name;
  return error;
}

/** `recordedFailure` for a workspace-file operation: a fixed label and a path-free error, never the user's path. */
export function recordedWorkspaceFileFailure(what: string): (caught: unknown) => void {
  const report = recordedFailure(what, undefined);
  return (caught) => report(pathFreeError(caught));
}
