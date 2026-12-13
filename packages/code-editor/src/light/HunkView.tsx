/**
 * Hunks as the diff mode draws them when a host holds the patch's windows rather than two whole files (a run's `git diff`
 * in the VS Code webview, the change sheet's per-file hunks): a `@@` header, then a sign and the text per line, with the
 * old and new line numbers when the rows carry them. The sign is drawn as well as the tint, so colour is never the only
 * cue. Wide lines scroll sideways inside the box, so it reads at 360px.
 */

import type { CSSProperties } from 'react';
import { DEFAULT_TONES, DEFAULT_TYPEFACE, tint, type CodeTones, type CodeTypeface } from '../tones';

export interface HunkViewRow { kind: 'context' | 'add' | 'del'; text: string; oldLine?: number | undefined; newLine?: number | undefined }
export interface HunkViewHunk { header: string; rows: readonly HunkViewRow[] }

export interface HunkViewProps {
    hunks: readonly HunkViewHunk[];
    tones?: CodeTones | undefined;
    typeface?: CodeTypeface | undefined;
    /** Draw the old / new line-number columns (rows without numbers show empty cells otherwise). Default: when any row has one. */
    lineNumbers?: boolean | undefined;
}

const SIGN = { context: ' ', add: '+', del: '−' } as const;

export function HunkView({ hunks, tones = DEFAULT_TONES, typeface = DEFAULT_TYPEFACE, lineNumbers }: HunkViewProps) {
    const numbered = lineNumbers ?? hunks.some((h) => h.rows.some((r) => r.oldLine !== undefined || r.newLine !== undefined));
    const num: CSSProperties = { userSelect: 'none', color: tones.muted, textAlign: 'right', padding: '0 8px', minWidth: 38, borderRight: `1px solid ${tones.border}` };
    const tintOf = { context: undefined, add: tint(tones.diffAdded, 16), del: tint(tones.diffRemoved, 16) } as const;
    const signTone = { context: tones.muted, add: tones.diffAdded, del: tones.diffRemoved } as const;
    return (
        <div data-code-hunks style={{ ...typeface.mono, border: `1px solid ${tones.border}`, borderRadius: 4, overflowX: 'auto', background: tones.bg, color: tones.text }}>
            {hunks.map((hunk, h) => (
                <table key={h} style={{ borderCollapse: 'collapse', width: '100%' }}>
                    {hunk.header && <caption style={{ ...typeface.meta, textAlign: 'start', padding: '2px 6px', background: tones.panel, color: tones.muted }}>{hunk.header}</caption>}
                    <tbody>
                        {hunk.rows.map((row, i) => (
                            <tr key={i} data-row={row.kind} style={{ background: tintOf[row.kind] }}>
                                {numbered && <td style={num}>{row.oldLine ?? ''}</td>}
                                {numbered && <td style={num}>{row.newLine ?? ''}</td>}
                                <td aria-hidden="true" style={{ padding: '0 4px 0 6px', color: signTone[row.kind] }}>{SIGN[row.kind]}</td>
                                <td style={{ padding: '0 6px 0 0', whiteSpace: 'pre', width: '100%' }}>{row.text}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ))}
        </div>
    );
}
