/**
 * The ONE picked piece (the mockup's `ui.piece`, M:3097, M:4405, M:4527, M:4567), shared by the stage and the host's Room design
 * tab while the world is in Design mode. The stage's pick lives in the interaction layer (`worldSelection`, keyed
 * `furniture:<id>`, the key `hqFurniture.tsx` tags each piece with); the host's lives in `WorldRoom.picked`. This keeps them one
 * value: a piece picked (or let go) in the world is reported through `WorldRoom.onPick`, and one the tab picks (or adds) is picked
 * in the world, so its gizmo, glow, Turn / Remove bar and R / Delete keys act on it. Outside Design mode nothing is picked.
 */

import { useEffect, useRef } from 'react';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { StageBus } from '../../anchor/stageBus';
import { setWorldSelected, useWorldSelected, worldSelectedOf } from '../../interaction/worldSelection';
import type { WorldRoom } from '../../../viewSpec/agentWorldTypes';

const PIECE = 'furniture:';

/** The interaction key a piece is tagged with. */
export function furnitureKey(id: string): string {
    return PIECE + id;
}

/** The piece a picked key names, or null for any other key (an agent, a place) or no pick. */
export function pieceOfKey(key: string | null): string | null {
    return key && key.startsWith(PIECE) ? key.slice(PIECE.length) : null;
}

/** Keeps the stage's picked piece and the host's (`room.picked` / `room.onPick`) one value while `designing`. Returns the piece. */
export function usePickedPiece(bus: StageBus | null, room: WorldRoom | undefined, designing: boolean): string | null {
    const selected = useWorldSelected(bus);
    const stagePiece = designing ? pieceOfKey(selected) : null;
    const hostPiece = room?.picked;
    const live = useRef(room);
    live.current = room;

    // The stage picked a piece or let go of it (a click on nothing, another object, leaving Design mode): the host hears it —
    // whenever it differs from the host's, or from what the host last heard (a host that has not echoed the pick back yet
    // still hears the let-go). A pick the host itself pushed to the stage (below) is not reported back.
    const reported = useRef<string | null>(stagePiece);
    useEffect(() => {
        const host = live.current;
        const told = reported.current;
        reported.current = stagePiece;
        if (host?.onPick && ((host.picked ?? null) !== stagePiece || told !== stagePiece)) host.onPick(stagePiece);
    }, [stagePiece]);

    // The host picked a piece (the tab's Selected, a piece it just added) or let go of it: the stage picks it too. Only on the
    // host's change, so a pick the stage just made is never pushed back over by the host's previous value.
    useEffect(() => {
        if (!bus || !designing || hostPiece === undefined) return;
        const current = pieceOfKey(worldSelectedOf(bus));
        if ((hostPiece ?? null) === current) return;
        reported.current = hostPiece ?? null;
        if (hostPiece) setWorldSelected(bus, furnitureKey(hostPiece));
        else if (current) setWorldSelected(bus, null);
    }, [bus, designing, hostPiece]);

    // The picked piece left the design (an undo, a preset, an uploaded design, another window removed it): let go of it on both
    // sides, so neither the tab's Selected nor the stage's grips act on a piece that is not there. Only on that change (the
    // piece was in the last design and is not in this one), so a pick made just before its piece lands is never dropped.
    const picked = designing ? hostPiece ?? stagePiece : null;
    const design = room?.design;
    const lastDesign = useRef(design);
    useEffect(() => {
        const before = lastDesign.current;
        lastDesign.current = design;
        if (!picked || !before || !design || before === design) return;
        if (!hasPiece(before, picked) || hasPiece(design, picked)) return;
        live.current?.onPick?.(null);
        if (bus && pieceOfKey(worldSelectedOf(bus)) === picked) setWorldSelected(bus, null);
    }, [bus, design, picked]);

    return picked;
}

function hasPiece(design: CanvasRoomDesign, id: string): boolean {
    return design.furniture.some((item) => item.id === id);
}
