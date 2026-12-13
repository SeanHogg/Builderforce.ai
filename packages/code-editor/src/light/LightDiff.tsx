/**
 * The light diff (AE-G060): one change as a unified or side-by-side table, over the ONE line diff. It is the diff mode
 * wherever Monaco is not loaded (the VS Code webview, a short text such as a prompt's history) and it is what Monaco's
 * DiffEditor falls back to being: the same rows, the same marks, the same tokens. Lines wrap, so it reads at 360px.
 */

import { useMemo, type CSSProperties } from 'react';
import { diffLines, sideBySide, type DiffRow } from '../diff';
import { DEFAULT_TONES, DEFAULT_TYPEFACE, tint, type CodeTones, type CodeTypeface } from '../tones';

export type DiffView = 'unified' | 'split';

export interface LightDiffProps {
    before: string | null;
    after: string | null;
    view?: DiffView | undefined;
    tones?: CodeTones | undefined;
    typeface?: CodeTypeface | undefined;
}

const SIGN: Record<DiffRow['op'], string> = { add: '+', remove: '−', equal: ' ' };

export function LightDiff({ before, after, view = 'unified', tones = DEFAULT_TONES, typeface = DEFAULT_TYPEFACE }: LightDiffProps) {
    const rows = useMemo(() => diffLines(before ?? '', after ?? ''), [before, after]);
    const mono: CSSProperties = { ...typeface.mono, whiteSpace: 'pre-wrap', wordBreak: 'break-word' };
    const gutter: CSSProperties = { userSelect: 'none', color: tones.muted, textAlign: 'right', padding: '1px 8px', minWidth: 38, borderRight: `1px solid ${tones.border}` };
    const added = tint(tones.diffAdded, 16), removed = tint(tones.diffRemoved, 16);
    return (
        <div data-code-diff={view} style={{ overflowX: 'auto', border: `1px solid ${tones.border}`, borderRadius: 8, background: tones.panel, color: tones.text }}>
            {view === 'split' ? <Split rows={rows} mono={mono} gutter={gutter} tones={tones} added={added} removed={removed} /> : <Unified rows={rows} mono={mono} gutter={gutter} tones={tones} added={added} removed={removed} />}
        </div>
    );
}

interface TableProps { rows: readonly DiffRow[]; mono: CSSProperties; gutter: CSSProperties; tones: CodeTones; added: string; removed: string }

function Unified({ rows, mono, gutter, tones, added, removed }: TableProps) {
    return (
        <table style={{ borderCollapse: 'collapse', width: '100%', ...mono }}>
            <tbody>
                {rows.map((r, i) => (
                    <tr key={i} data-diff-row={r.op} style={{ background: r.op === 'add' ? added : r.op === 'remove' ? removed : 'transparent' }}>
                        <td style={gutter}>{r.oldLine ?? ''}</td>
                        <td style={gutter}>{r.newLine ?? ''}</td>
                        <td aria-hidden="true" style={{ padding: '1px 4px 1px 8px', color: tones.muted }}>{SIGN[r.op]}</td>
                        <td style={{ padding: '1px 10px 1px 0', width: '100%' }}>{r.text || ' '}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function Split({ rows, mono, gutter, tones, added, removed }: TableProps) {
    const pairs = useMemo(() => sideBySide(rows), [rows]);
    return (
        <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', ...mono }}>
            <tbody>
                {pairs.map((p, i) => (
                    <tr key={i}>
                        <td style={gutter}>{p.left?.line ?? ''}</td>
                        <td style={{ padding: '1px 10px', width: '50%', background: p.changed && p.left ? removed : 'transparent', borderRight: `1px solid ${tones.border}` }}>{p.left?.text || ' '}</td>
                        <td style={gutter}>{p.right?.line ?? ''}</td>
                        <td style={{ padding: '1px 10px', width: '50%', background: p.changed && p.right ? added : 'transparent' }}>{p.right?.text || ' '}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
