/**
 * The findings pins on the stage (PRD 43 B3: pins are per-station data and clickable): a numbered badge above each
 * pinned station's mark, in its worst finding's severity tone. Each badge is a DOM button whose transform is written from
 * the stage's frame loop (`StageBus.onFrame`), so a pan, zoom or tilt moves it with no React commit; hidden during a
 * tween (the marks are between placements) and while its station is not drawn. Activating one opens the station's card,
 * as the map's pin always did. Words come from the catalog (`pinFindings`).
 */

import type { KnowledgeGraphLabels } from '../../labels';
import { cssVar, type ThemeTone } from '../../scene/themeColors';
import { counted } from '../../surface/plural';
import type { Station } from '../../surface/stations';
import type { Pin } from '../../surface/useSurface';
import { TYPE } from '../../surface/ui/type';
import { useMarkBadge } from '../anchor/useMarkBadge';

const PIN = 22;

export interface StagePinsProps {
    pins: readonly Pin[];
    stations: ReadonlyMap<string, Station>;
    labels: KnowledgeGraphLabels;
    onActivate(key: string): void;
}

export function StagePins({ pins, stations, labels, onActivate }: StagePinsProps) {
    return (
        <>
            {pins.map((pin) => {
                const station = stations.get(pin.stationId);
                return station ? <StagePin key={pin.stationId} pin={pin} station={station} labels={labels} onActivate={onActivate} /> : null;
            })}
        </>
    );
}

function StagePin({ pin, station, labels, onActivate }: { pin: Pin; station: Station; labels: KnowledgeGraphLabels; onActivate(key: string): void }) {
    const key = `st:${station.id}`;
    const ref = useMarkBadge<HTMLButtonElement>(key, PIN);
    return () => { offFrame(); offSettle(); offTween(); };
    }, [bus, key]);
    return (
        <button
            ref={ref} type="button" data-pin={station.id} onClick={() => onActivate(key)}
            aria-label={counted(labels, 'pinFindings', pin.count, { name: station.name })}
            style={{
                position: 'absolute', left: 0, top: 0, width: PIN, height: PIN, padding: 0, borderRadius: 999, cursor: 'pointer', visibility: 'hidden',
                border: `1.5px solid ${cssVar('bg')}`, background: cssVar(`sev${station.anti}` as ThemeTone), color: cssVar('bg'), ...TYPE.status,
            }}
        >
            {pin.count}
        </button>
    );
}
