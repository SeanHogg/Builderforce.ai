/** The ONE code editor (`@builderforce/code-editor`) draws with `--bf-*` tokens; inside the view they are re-pointed at the `--kg-*` ones (always defined at the root). Every code and diff view takes this as its `style`. */
import type { CSSProperties } from 'react';
import { TYPE } from './type';

export const KG_CODE_STYLE = {
    ...TYPE.mono,
    '--bf-text': 'var(--kg-text)', '--bf-text-muted': 'var(--kg-muted)', '--bf-accent': 'var(--kg-accent)', '--bf-warning': 'var(--kg-partner)',
    '--bf-link': 'var(--kg-line-5)', '--bf-surface': 'var(--kg-bg)', '--bf-surface-2': 'var(--kg-panel)', '--bf-border': 'var(--kg-border)',
    '--bf-success': 'var(--kg-diff-added)', '--bf-danger': 'var(--kg-diff-removed)',
} as CSSProperties;
