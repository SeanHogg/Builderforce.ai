/**
 * The Changes chip (design prototype `#workBtn`), beside the review status button: a live dot (it pulses while an agent writes), "Agent writing · 3 files" (or
 * "3 files" once the run is over) and "+a −d" when the host counted lines. Hidden when nothing is written; a click opens the Changes sheet, a second returns to
 * the Act tab. Narrow (the wrapped header) keeps the dot and the count.
 */

import type { KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { swatch } from '../../styles';
import { ghostButtonStyle } from '../ui';
import { TYPE } from '../ui/type';
import { changeTotals } from './changeModel';
import { chipText, filesText } from './changeText';
import type { ChangesSurface } from './useChangesSurface';

export interface ChangesChipProps {
    /** Null when the host handed the view no `changes` port: the chip then draws nothing. */
    changes: ChangesSurface | null;
    labels: KnowledgeGraphLabels;
    narrow: boolean;
}

export function ChangesChip({ changes, labels, narrow }: ChangesChipProps) {
    if (!changes) return null;
    const { files, set, open } = changes;
    if (files.length === 0) return null;
    const running = set?.running === true;
    const totals = changeTotals(files);
    const title = labels.surface.changes.chipTitle;
    return (
        <button
            type="button" data-testid="kg-changes-chip" data-running={running ? 'true' : 'false'} aria-pressed={open} aria-label={`${title}: ${chipText(labels, files.length, running)}`} title={title}
            onClick={changes.toggle} style={{ ...ghostButtonStyle(open), minWidth: 0, overflow: 'hidden' }}
        >
            <span aria-hidden="true" data-testid="kg-changes-dot" className={running ? 'kg-live' : undefined} style={swatch(cssVar(running ? 'agrees' : 'muted'))} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{narrow ? filesText(labels, files.length) : chipText(labels, files.length, running)}</span>
            {totals.counted && !narrow && (
                <>
                    <span data-testid="kg-changes-added" style={{ ...TYPE.mono, color: cssVar('diffAdded') }}>+{totals.added}</span>
                    <span data-testid="kg-changes-removed" style={{ ...TYPE.mono, color: cssVar('diffRemoved') }}>−{totals.removed}</span>
                </>
            )}
        </button>
    );
}
