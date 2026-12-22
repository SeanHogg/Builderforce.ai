/**
 * The captions over the missing fundamentals' ghost buildings (the mockup's ghost chip, M:2487): the fundamental's name
 * and an *Add?* button that sends its ask to an agent (`AskedGhosts.onAdd`, the host's compose seam). The shells are the
 * layer's `ghostBoxes`; these are the world's site labels, one per lot, above its roof. The button's accessible name is
 * its visible words after the ghost's name ("Health check: Add?"); the full ask is its tooltip.
 */

import { Html } from '@react-three/drei';
import { fillTemplate } from '../../../labels';
import type { AskedGhosts } from '../../../surface/askedGhosts';
import type { CapabilityLot } from './capabilityLots';

const ABOVE_ROOF = 0.8;

export function MissingGhostCaptions({ lots, asked }: { lots: readonly CapabilityLot[]; asked: AskedGhosts }) {
    return <>
        {lots.map((lot) => {
            const ghost = asked.ghosts.find((g) => g.id === lot.id);
            if (!ghost) return null;
            return <Html key={lot.key} center position={[lot.x, lot.top + ABOVE_ROOF, lot.z]} zIndexRange={[4, 1]}>
                <span className="aw-site-label" data-construction="missing" data-ghost={ghost.id}>
                    <span title={ghost.file}>{ghost.label}</span>
                    {asked.onAdd && (
                        <button type="button" className="ds-btn sm" data-testid={`kg-ghost-add-${ghost.id}`} title={ghost.ask}
                            aria-label={fillTemplate(asked.addAria, { label: ghost.label })} onClick={() => asked.onAdd?.(ghost.ask)}>{asked.addLabel}</button>
                    )}
                </span>
            </Html>;
        })}
    </>;
}
