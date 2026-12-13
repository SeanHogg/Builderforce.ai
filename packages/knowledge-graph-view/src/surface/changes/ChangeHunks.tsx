/**
 * One file's diff, inline under its row: the hunks the host sent, else the ones it reads on expand (`readHunks`, the cloud's). The hunks are
 * drawn by the ONE code surface's diff mode (`@builderforce/code-editor`), tinted by the compare tokens so both themes read.
 */

import { useEffect, useState } from 'react';
import { CodeSurface } from '@builderforce/code-editor';
import type { KnowledgeGraphLabels } from '../../labels';
import { muted } from '../../styles';
import { KG_CODE_TONES, KG_CODE_TYPEFACE } from '../ui/codeTones';
import type { WorkingChange, WorkingChangeHunk, WorkingChangesPort } from './types';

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

export function ChangeHunks({ read, labels }: { read: HunkRead; labels: KnowledgeGraphLabels }) {
    const t = labels.surface.changes;
    if (read.state === 'loading') return <p role="status" style={{ ...muted, margin: 0 }}>{t.loadingDiff}</p>;
    if (read.state === 'failed') return <p role="alert" style={{ ...muted, margin: 0 }}>{t.diffFailed}</p>;
    if (read.hunks.length === 0) return <p style={{ ...muted, margin: 0 }}>{t.noDiff}</p>;
    return (
        <div data-testid="kg-change-diff">
            <CodeSurface mode="diff" hunks={read.hunks} lineNumbers={false} tones={KG_CODE_TONES} typeface={KG_CODE_TYPEFACE} />
        </div>
    );
}
