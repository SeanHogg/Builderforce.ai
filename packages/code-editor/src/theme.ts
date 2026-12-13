import type { CSSProperties } from 'react';

/** The code face. Colours are the design system's `--bf-*` tokens straight in the styles; a host with its own theme re-points them on the surface's `style`. */
export const CODE_FONT: CSSProperties = { fontFamily: 'var(--bf-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)', fontSize: 12.5 };

/** A tint of a `--bf-*` token over whatever is behind it: a reading band, a hovered symbol, a diff wash. */
export const tint = (token: string, percent: number): string => `color-mix(in srgb, var(${token}, currentColor) ${percent}%, transparent)`;

/** A diff row's line-number cell. */
export const GUTTER: CSSProperties = { userSelect: 'none', color: 'var(--bf-text-muted)', textAlign: 'right', padding: '0 8px', minWidth: 38, borderRight: '1px solid var(--bf-border)' };
