/**
 * The replica's pack facts as words (PRD 41 A11 rule 6): the last pack's size (compressed, and as a percentage
 * of the same rows as JSON) and the parts sent and left. ONE reading for the Sync drawer's replica row and the
 * Run panel's, so they can never disagree. Pure.
 */

import { byteSize } from '@builderforce/format-bytes';
import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import type { ReplicaState } from '../../types';

/** "12.4 MB", "830.0 KB", "312 B": the shared byte rule, with the unit from the labels (so each language writes its own). */
export function packBytes(labels: KnowledgeGraphLabels, bytes: number): string {
    const { value, unit } = byteSize(bytes);
    return fillTemplate(labels.surface.sync[`replicaUnit${unit}`], { value });
}

/** The last pack's line; null when nothing has been sent yet. */
export function replicaPackText(labels: KnowledgeGraphLabels, replica: ReplicaState): string | null {
    const p = replica.lastPack;
    if (!p) return null;
    return fillTemplate(labels.surface.sync.replicaPack, { size: packBytes(labels, p.bytes), percent: p.percent.toLocaleString(undefined, { maximumFractionDigits: 1 }), files: p.files.toLocaleString() });
}

/** "Sending part 2 of 5 (3 left)." while a multi-part pack is going; null otherwise. */
export function replicaPartsText(labels: KnowledgeGraphLabels, replica: ReplicaState): string | null {
    const p = replica.parts;
    if (!p || p.total < 2) return null;
    return fillTemplate(labels.surface.sync.replicaParts, { sent: Math.min(p.total, p.sent + 1), total: p.total, left: Math.max(0, p.total - p.sent - 1) });
}
