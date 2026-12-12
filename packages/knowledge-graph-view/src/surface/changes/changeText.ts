/** The Changes sheet's sentences, filled from the labels (the one place a file count or a row's who-line is worded). */

import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import type { WorkingChange, WorkingChangeStatus } from './types';

/** "1 file" / "5 files". */
export function filesText(labels: KnowledgeGraphLabels, count: number): string {
    const t = labels.surface.changes;
    return count === 1 ? t.fileOne : fillTemplate(t.fileMany, { count });
}

/** The chip's words: "Agent writing · 3 files" while a run is live, else "3 files". */
export function chipText(labels: KnowledgeGraphLabels, count: number, running: boolean): string {
    const files = filesText(labels, count);
    return running ? fillTemplate(labels.surface.changes.chipWriting, { files }) : files;
}

export function statusWord(labels: KnowledgeGraphLabels, status: WorkingChangeStatus): string {
    const t = labels.surface.changes;
    return status === 'added' ? t.statusAdded : status === 'deleted' ? t.statusDeleted : status === 'renamed' ? t.statusRenamed : t.statusModified;
}

/** "Ticket #412 · kimi-for-coding"; undefined when the host recorded neither. */
export function whoLine(labels: KnowledgeGraphLabels, file: Pick<WorkingChange, 'ticketId' | 'agent'>): string | undefined {
    const parts = [file.ticketId !== undefined ? fillTemplate(labels.surface.changes.ticket, { id: file.ticketId }) : undefined, file.agent].filter((p): p is string => !!p);
    return parts.length > 0 ? parts.join(' · ') : undefined;
}
