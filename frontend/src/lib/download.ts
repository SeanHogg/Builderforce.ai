/**
 * Browser download — the ONE implementation.
 *
 * The "make a Blob URL, click a hidden <a>, revoke" dance was inlined in a dozen
 * places (API clients, admin panels, export buttons), each with its own subtle
 * differences — some revoked the object URL synchronously right after `.click()`,
 * which races the download in Safari/Firefox. This is the correct version:
 * append to the document, click, remove, and revoke on the next tick.
 */
import { StudioError, type SaveTargetOpening } from '@builderforce/model-studio';
import { recordedFailure } from '@/lib/reportError';

/** Trigger a download of an already-built Blob. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The File System Access save picker, where the browser has one (Chromium). */
interface SavePickerHandle {
  createWritable(): Promise<WritableStream<Uint8Array>>;
  /** Chromium's `FileSystemHandle.remove()`; absent elsewhere. */
  remove?(): Promise<void>;
}

interface SavePickerWindow {
  showSaveFilePicker?(options: { suggestedName?: string }): Promise<SavePickerHandle>;
}

/**
 * Open a file the person picks, to be written chunk by chunk (the Model Studio's
 * `StudioFiles.openSaveTarget`): a multi-GB model is never held in memory. The picker is called
 * IMMEDIATELY — the caller invokes this from the click, before any fetch, so the click's user
 * activation is still live. Only `close()` commits the file; `abort()` discards it.
 *
 * Answers `'cancelled'` when the person dismisses the picker, and `null` when this browser
 * cannot stream to disk (no picker, or it refused one): the caller then saves only a small file,
 * as a Blob.
 */
export async function openSaveTarget(filename: string, _sizeHint?: number): Promise<SaveTargetOpening> {
  const picker = typeof window === 'undefined' ? undefined : (window as unknown as SavePickerWindow).showSaveFilePicker;
  if (!picker) return null;
  let handle: SavePickerHandle;
  try {
    handle = await picker.call(window, { suggestedName: filename });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    if (error instanceof DOMException && error.name === 'SecurityError') return null;
    throw error;
  }
  const writer = (await handle.createWritable()).getWriter();
  return {
    write: (chunk) => writer.write(chunk),
    close: () => writer.close(),
    abort: async (reason) => {
      try {
        await writer.abort(reason);
      } finally {
        // The picker already created the (empty) file: an aborted save removes it too.
        await removeAbandoned(handle, filename);
      }
    },
  };
}

/**
 * Remove the file an aborted save left behind. A browser without `FileSystemFileHandle.remove`,
 * or one that refuses it, leaves the empty file: REPORTED, and the person is told it may remain
 * (`artifactPartialFileRemains`, a localized Studio error naming the file).
 */
async function removeAbandoned(handle: SavePickerHandle, filename: string): Promise<void> {
  const report = recordedFailure(`Removing the abandoned download ${filename}`, undefined);
  if (!handle.remove) {
    report(new Error('this browser cannot remove a picked file'));
    throw new StudioError('artifactPartialFileRemains', filename);
  }
  try {
    await handle.remove();
  } catch (error) {
    report(error);
    throw new StudioError('artifactPartialFileRemains', filename);
  }
}

/** Trigger a download of text content (CSV, markdown, JSON, HTML, …). */
export function downloadText(text: string, filename: string, mimeType = 'text/plain'): void {
  downloadBlob(new Blob([text], { type: `${mimeType};charset=utf-8` }), filename);
}

/** Trigger a download of a value serialized as pretty-printed JSON. */
export function downloadJson(value: unknown, filename: string): void {
  downloadText(JSON.stringify(value, null, 2), filename, 'application/json');
}

/**
 * Read the filename a response advertises via `Content-Disposition`, falling
 * back to the caller's default — so server-named exports keep their name.
 */
export function filenameFromResponse(res: Response, fallback: string): string {
  const cd = res.headers.get('content-disposition') ?? '';
  return /filename="?([^";]+)"?/.exec(cd)?.[1] ?? fallback;
}

export interface CsvOptions {
  /** 'always' quotes every cell (default); 'minimal' quotes only cells holding a comma, quote or line break. */
  quote?: 'always' | 'minimal';
  /** Row separator; RFC 4180's CRLF by default. */
  eol?: string;
}

/** Turn a header row + body rows into RFC-4180 CSV (quotes escaped, CRLF rows by default). */
export function toCsv(
  head: string[],
  rows: Array<Array<string | number | null | undefined>>,
  { quote = 'always', eol = '\r\n' }: CsvOptions = {},
): string {
  const cell = (v: string | number | null | undefined) => {
    const s = String(v ?? '');
    return quote === 'minimal' && !/[",\r\n]/.test(s) ? s : `"${s.replace(/"/g, '""')}"`;
  };
  return [head.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join(eol);
}
