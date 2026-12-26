/**
 * One file of the Changes sheet (design prototype `.chg .file`): the status badge (A / M / D / R), the name, then the line counts, or when the host has none the
 * time of the write; a sub-line says which ticket and agent wrote it when the host records that. A click opens the file's diff inline with "Show in the picture"
 * (selects its node) and "Open the diff" / "Open on the branch" (the host's own). The row is a disclosure button: one open at a time (the panel's).
 */

import type { KnowledgeGraphLabels } from '../../labels';
import { cssVar, type ThemeTone } from '../../scene/themeColors';
import { button, muted } from '../../styles';
import { timeAgo } from '../timeAgo';
import { TYPE } from '../ui/type';
import { fileNameOf, STATUS_LETTER } from './changeModel';
import { statusWord, whoLine } from './changeText';
import { ChangeHunks, useHunks } from './ChangeHunks';
import type { WorkingChange, WorkingChangesPort } from './types';

const STATUS_TONE: Record<WorkingChange['status'], ThemeTone> = { added: 'diffAdded', modified: 'changed', deleted: 'diffRemoved', renamed: 'changed' };

export interface ChangeRowProps {
    file: WorkingChange;
    labels: KnowledgeGraphLabels;
    port: WorkingChangesPort;
    open: boolean;
    /** The graph holds a node for this file, so it can be shown in the picture. */
    inPicture: boolean;
    cloud: boolean;
    now: number;
    onToggle(): void;
    onShow(): void;
}

export function ChangeRow({ file, labels, port, open, inPicture, cloud, now, onToggle, onShow }: ChangeRowProps) {
    const t = labels.surface.changes;
    const word = statusWord(labels, file.status);
    const counted = file.added !== undefined || file.removed !== undefined;
    const when = counted ? undefined : timeAgo(file.at, now, { justNowSeconds: 45 });
    const who = whoLine(labels, file);
    const read = useHunks(port, file, open);
    return (
        <li data-testid="kg-change-row" data-path={file.path} data-status={file.status} style={{ listStyle: 'none' }}>
            <button
                type="button" aria-expanded={open} title={`${file.path} · ${word}`} onClick={onToggle}
                style={{
                    display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 'var(--kg-control, 40px)', padding: '0 4px', border: 0, borderRadius: 4, textAlign: 'start',
                    background: open ? cssVar('accentSoft') : 'transparent', color: cssVar('text'), font: 'inherit', cursor: 'pointer',
                }}
            >
                <span
                    data-testid="kg-change-status" aria-label={word} role="img"
                    style={{ ...TYPE.tag, display: 'inline-grid', placeItems: 'center', width: 16, height: 16, borderRadius: 3, flex: 'none', background: cssVar(STATUS_TONE[file.status]), color: cssVar('bg') }}
                >
                    {STATUS_LETTER[file.status]}
                </span>
                <span style={{ ...TYPE.mono, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fileNameOf(file.path)}</span>
                <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6, whiteSpace: 'nowrap', flex: 'none' }}>
                    {counted ? (
                        <>
                            <span style={{ ...TYPE.mono, color: cssVar('diffAdded') }}>+{file.added ?? 0}</span>
                            <span style={{ ...TYPE.mono, color: cssVar('diffRemoved') }}>−{file.removed ?? 0}</span>
                        </>
                    ) : when && <span style={TYPE.meta}>{when}</span>}
                </span>
            </button>
            {who && <div style={{ ...TYPE.meta, padding: '0 4px 6px 28px' }}>{who}</div>}
            {open && (
                <div style={{ display: 'grid', gap: 6, padding: '0 0 8px 28px' }}>
                    <ChangeHunks read={read} labels={labels} />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        {inPicture
                            ? <button type="button" data-action="show" onClick={onShow} style={button}>{t.showInPicture}</button>
                            : <span style={muted}>{t.newFile}</span>}
                        {port.open && <button type="button" data-action="open" onClick={() => port.open?.(file.path)} style={button}>{cloud ? t.openBranch : t.openDiff}</button>}
                    </div>
                </div>
            )}
        </li>
    );
}
