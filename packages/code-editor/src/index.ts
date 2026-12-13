/**
 * `@builderforce/code-editor` (AE-G060): ONE code surface and ONE line diff for every host. See `CodeSurface.tsx`.
 * The diff's pure surface is also a subpath (`@builderforce/code-editor/diff`) for hosts that render nothing (the run report).
 */
export { CodeSurface, type CodeSurfaceProps, type DiffHunksProps, type DiffModeProps, type EditModeProps, type ReadModeProps } from './CodeSurface';
export { ReadSurface } from './read/ReadSurface';
export { LightDiff, type DiffView, type LightDiffProps } from './light/LightDiff';
export { HunkView, type HunkViewHunk, type HunkViewProps, type HunkViewRow } from './light/HunkView';
export { useMonaco, type MonacoLoader, type MonacoReactModule } from './monaco/useMonaco';
export type { MountHandler } from './monaco/MonacoSurfaces';
export type { CodeSurfaceLabels } from './labels';
export { DEFAULT_TONES, DEFAULT_TYPEFACE, tint, type CodeTones, type CodeTypeface, type CssColor } from './tones';
export { VIRTUAL_AFTER, READING_AT, codeRows, readingLineAt, scrollTopForLine, visibleWindow, type CodeRows, type Row } from './read/layout';
export { syntaxLight, type Token, type TokenKind } from './read/syntax';
export { ROW_PX } from './read/useReadWindow';
export { useVirtualRows, type VirtualRows, type VirtualRowsOptions } from './read/useVirtualRows';
export type { LensMark, LineSpan, RailMark, ReadDecorations, ReadFollowing, ReadSurfaceProps, ReadSticky, StickyLine } from './read/types';
export * from './diff';
