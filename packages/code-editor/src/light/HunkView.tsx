/** A patch's `@@` hunks as a table: a sign (colour is never the only cue) and the text per line, with line numbers when the rows carry them. Wide lines scroll sideways, so it reads at 360px. */

import type { CSSProperties } from 'react';
import { CODE_FONT, GUTTER, tint } from '../theme';

export interface HunkViewRow { kind: 'context' | 'add' | 'del'; text: string; oldLine?: number | undefined; newLine?: number | undefined }
export interface HunkViewHunk { header: string; rows: readonly HunkViewRow[] }

export interface HunkViewProps {
    hunks: readonly HunkViewHunk[];
    /** Draw the old / new line-number columns. Default: when any row has one. */
    lineNumbers?: boolean | undefined;
    /** The host's own theme: `--bf-*` overrides and type. */
    style?: CSSProperties | undefined;
}

const SIGN = { context: ' ', add: '+', del: '−' } as const;
const WASH = { context: undefined, add: tint('--bf-success', 16), del: tint('--bf-danger', 16) } as const;
const SIGN_TONE = { context: 'var(--bf-text-muted)', add: 'var(--bf-success)', del: 'var(--bf-danger)' } as const;

export function HunkView({ hunks, lineNumbers, style }: HunkViewProps) {
    const numbered = lineNumbers ?? hunks.some((h) => h.rows.some((r) => r.oldLine !== undefined || r.newLine !== undefined));
    return (
        <div data-code-hunks style={{ ...CODE_FONT, border: '1px solid var(--bf-border)', borderRadius: 4, overflowX: 'auto', background: 'var(--bf-surface)', color: 'var(--bf-text)', ...style }}>
            {hunks.map((hunk, h) => (
                <table key={h} style={{ borderCollapse: 'collapse', width: '100%' }}>
                    {hunk.header && <caption style={{ textAlign: 'start', padding: '2px 6px', background: 'var(--bf-surface-2)', color: 'var(--bf-text-muted)' }}>{hunk.header}</caption>}
                    <tbody>
                        {hunk.rows.map((row, i) => (
                            <tr key={i} data-row={row.kind} style={{ background: WASH[row.kind] }}>
                                {numbered && <td style={GUTTER}>{row.oldLine ?? ''}</td>}
                                {numbered && <td style={GUTTER}>{row.newLine ?? ''}</td>}
                                <td aria-hidden="true" style={{ padding: '0 4px 0 6px', color: SIGN_TONE[row.kind] }}>{SIGN[row.kind]}</td>
                                <td style={{ padding: '0 6px 0 0', whiteSpace: 'pre', width: '100%' }}>{row.text}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ))}
        </div>
    );
}
