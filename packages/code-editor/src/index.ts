/** `@builderforce/code-editor` (AE-G060): the ONE code editor every host shares. The line diff is the pure `./diff` subpath. */
export { ReadSurface } from './read/ReadSurface';
export type { LensMark, ReadDecorations, ReadSurfaceProps, StickyLine } from './read/types';
export type { Token } from './read/syntax';
export { isKeyword } from './read/syntax';
export { READING_AT, ROW_PX, VIRTUAL_AFTER, codeRows, readingLineAt, scrollTopForLine } from './read/layout';
export { useVirtualRows } from './read/useVirtualRows';
export { MonacoDiff, MonacoEdit, type MonacoLoader, type MountHandler } from './monaco/Monaco';
export { HunkView, type HunkViewHunk } from './light/HunkView';
export { LightDiff } from './light/LightDiff';
