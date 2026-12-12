/**
 * One file's diff, inline under its row: the hunks the host sent, else the ones it reads on expand (`readHunks`, the cloud's). A line is its sign and its text in the
 * mono face, tinted by the compare tokens (added / removed) so both themes read; the sign is drawn too, so colour is never the only cue.
 */

import { useEffect, useState } from 'react';
import type { KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { muted } from '../../styles';
import { TYPE } from '../ui/type';
import type { WorkingChange, WorkingChangeHunk, WorkingChangeRow, WorkingChangesPort } from './types';

export type HunkRead = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; hunks: readonly WorkingChangeHunk[] };

/** The file's hunks: its own, else read from the port once while `enabled` (the row is open). */
export function useHunks(port: WorkingChangesPort, file: WorkingChange, enabled: boolean): HunkRead {
    const own = file.hunks;
    const [read, setRead] = useState<HunkRead>({ state: 'loading' });
    useEffect(() => {
        if (!enabled || own || !port.readHunks) return undefined;
        let live = true;
        setRead({ state: 'loading' });
        port.readHunks(file.path).then(
            (hunks) => { if (live) setRead({ state: 'ready', hunks }); },
            // The row says it failed (a retry is closing and opening the row) and the console keeps the cause.
            (error: unknown) => { console.error('[knowledge-graph-view] reading a change\'s hunks failed', error); if (live) setRead({ state: 'failed' }); },
        );
        return () => { live = false; };
    }, [port, file.path, own, enabled]);
    return own ? { state: 'ready', hunks: own } : port.readHunks ? read : { state: 'ready', hunks: [] };
}

const SIGN: Record<WorkingChangeRow['kind'], string> = { context: ' ', add: '+', del: '−' };
const TINT: Record<WorkingChangeRow['kind'], string | undefined> = {
    context: undefined,
    add: `color-mix(in srgb, ${cssVar('diffAdded')} 16%, transparent)`,
    del: `color-mix(in srgb, ${cssVar('diffRemoved')} 16%, transparent)`,
};

export function ChangeHunks({ read, labels }: { read: HunkRead; labels: KnowledgeGraphLabels }) {
    const t = labels.surface.changes;
    if (read.state === 'loading') return <p role="status" style={{ ...muted, margin: 0 }}>{t.loadingDiff}</p>;
    if (read.state === 'failed') return <p role="alert" style={{ ...muted, margin: 0 }}>{t.diffFailed}</p>;
    if (read.hunks.length === 0) return <p style={{ ...muted, margin: 0 }}>{t.noDiff}</p>;
    return (
        <div data-testid="kg-change-diff" style={{ ...TYPE.mono, border: `1px solid ${cssVar('border')}`, borderRadius: 4, overflowX: 'auto', background: cssVar('bg') }}>
            {read.hunks.map((hunk, h) => (
                <div key={h}>
                    {hunk.header && <div style={{ ...TYPE.monoMeta, padding: '2px 6px', background: cssVar('panel2') }}>{hunk.header}</div>}
                    {hunk.rows.map((row, i) => (
                        <div key={i} data-row={row.kind} style={{ display: 'flex', gap: 6, padding: '0 6px', whiteSpace: 'pre', background: TINT[row.kind], color: cssVar('text') }}>
                            <span aria-hidden="true" style={{ flex: 'none', color: cssVar(row.kind === 'add' ? 'diffAdded' : row.kind === 'del' ? 'diffRemoved' : 'muted') }}>{SIGN[row.kind]}</span>
                            <span>{row.text}</span>
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );
}
