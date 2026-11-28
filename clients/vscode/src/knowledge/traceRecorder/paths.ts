/**
 * traceRecorder/paths.ts — the two path spellings the recorder (and its host) share: a `file:` URL for an
 * absolute path, and a forward-slash path with no trailing separator. One home, so nothing re-spells either.
 */

import { pathToFileURL } from 'node:url';

/** The `file:` URL of an absolute path (Windows drive letters, POSIX roots, spaces and `#`/`?` escaped). */
export function toFileUrl(absPath: string): string {
    return pathToFileURL(absPath).href;
}

/** `p` with forward slashes and no trailing slash. */
export function slashPath(p: string): string {
    return p.replace(/\\/g, '/').replace(/\/+$/, '');
}
