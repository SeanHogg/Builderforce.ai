/** The rows of one change (`diffLines`) as a unified or side-by-side table, for a short text such as a prompt's history. Lines wrap, so it reads at 360px. */

import { useMemo, type CSSProperties } from 'react';
import { sideBySide, type DiffRow } from '../diff';
import { CODE_FONT, GUTTER, tint } from '../theme';

export interface LightDiffProps {
    rows: readonly DiffRow[];
    view?: 'unified' | 'split' | undefined;
    /** The host's own theme: `--bf-*` overrides and type. */
    style?: CSSProperties | undefined;
}

const SIGN: Record<DiffRow['op'], string> = { add: '+', remove: '−', equal: ' ' };
const ADDED = tint('--bf-success', 16), REMOVED = tint('--bf-danger', 16);
const TABLE: CSSProperties = { borderCollapse: 'collapse', width: '100%', whiteSpace: 'pre-wrap', wordBreak: 'break-word' };
const GUTTER_CELL: CSSProperties = { ...GUTTER, padding: '1px 8px' };

export function LightDiff({ rows, view = 'unified', style }: LightDiffProps) {
    const pairs = useMemo(() => (view === 'split' ? sideBySide(rows) : []), [rows, view]);
    return (
        <div data-code-diff={view} style={{ ...CODE_FONT, overflowX: 'auto', border: '1px solid var(--bf-border)', borderRadius: 8, background: 'var(--bf-surface-2)', color: 'var(--bf-text)', ...style }}>
            {view === 'split' ? (
                <table style={{ ...TABLE, tableLayout: 'fixed' }}>
                    <tbody>
                        {pairs.map((p, i) => (
                            <tr key={i}>
                                <td style={GUTTER_CELL}>{p.left?.line ?? ''}</td>
                                <td style={{ padding: '1px 10px', width: '50%', background: p.changed && p.left ? REMOVED : 'transparent', borderRight: '1px solid var(--bf-border)' }}>{p.left?.text || ' '}</td>
                                <td style={GUTTER_CELL}>{p.right?.line ?? ''}</td>
                                <td style={{ padding: '1px 10px', width: '50%', background: p.changed && p.right ? ADDED : 'transparent' }}>{p.right?.text || ' '}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ) : (
                <table style={TABLE}>
                    <tbody>
                        {rows.map((r, i) => (
                            <tr key={i} data-diff-row={r.op} style={{ background: r.op === 'add' ? ADDED : r.op === 'remove' ? REMOVED : 'transparent' }}>
                                <td style={GUTTER_CELL}>{r.oldLine ?? ''}</td>
                                <td style={GUTTER_CELL}>{r.newLine ?? ''}</td>
                                <td aria-hidden="true" style={{ padding: '1px 4px 1px 8px', color: 'var(--bf-text-muted)' }}>{SIGN[r.op]}</td>
                                <td style={{ padding: '1px 10px 1px 0', width: '100%' }}>{r.text || ' '}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    );
}
