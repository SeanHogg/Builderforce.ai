/**
 * The notebook kernel's size limits (UX-G019). No imports, so the kernel thread bundle
 * (`notebookKernelThread.ts` → `quickjsCell.ts`) takes these numbers and nothing else from the host side.
 */

/** The longest cell source accepted (64 KB). */
export const MAX_NOTEBOOK_SOURCE_CHARS = 64 * 1024;
/** The largest frame accepted, as JSON (4 MB). */
export const MAX_NOTEBOOK_FRAME_CHARS = 4 * 1024 * 1024;
/** The largest reply accepted, as JSON (4 MB) — measured inside the isolate, before any host copy. */
export const MAX_NOTEBOOK_REPLY_CHARS = 4 * 1024 * 1024;
/** A cheap pre-cap on the frame's row (and column) count, checked before the rows are mapped or serialized. */
export const MAX_NOTEBOOK_FRAME_ROWS = 200_000;
