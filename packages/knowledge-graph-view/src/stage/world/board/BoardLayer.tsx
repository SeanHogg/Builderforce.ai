/**
 * The board's world layer (`worldLayers.ts`, id `board`): the adapter that reads the shell's places (`usePlaceLayer`) and
 * lays the board behind the HQ (a card a person moved lies on its own spot instead, `placeRows`), its pad tagged for its rows (landmark `board`: Ideas on the web, the task board in the editor) and every card lying on it,
 * each tagged for its own row. The visuals (`BoardPad`, `BoardCard`) take only what `boardScene` derives here; the board's
 * plate comes from the one place-plate system (`placeAnchors`, anchor `board`). Everything it draws is in design units,
 * scaled by `U`.
 */

import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { ThemeColors, WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { WorldLayerProps } from '../worldLayers';
import type { WorkspaceSiteValue } from '../hq/siteContext';
import { placeHandle, sharedPlaceHandle } from '../placeHandle';
import { rowsIn } from '../placeRegistry';
import { usePlaceLayer } from '../usePlaceLayer';
import { useShapeGeometry } from '../worldShapes';
import { boardBands, boardPadFor, cardSlots, type BoardPadRect, type Slot } from './boardLayout';
import { placeRows, slottedCount } from '../field/placedSlots';
import { CARD_SIZE, cardSharpness, type CardSize } from './cardFace';
import { cardLines, cardTones, type CardTones } from './cardTexture';
import { BoardCard, CARD_PLANE } from './BoardCard';
import { BoardPad } from './BoardPad';

type PlaceTag = ReturnType<typeof placeHandle>;

/** One card as the board draws it: its row's tag, where it lies, its words and its tones. */
export interface BoardCardScene {
    key: string;
    tag: PlaceTag;
    slot: Slot;
    size: CardSize;
    title: string;
    lines: string[];
    tones: CardTones;
}

/** The board as drawn: the pad's tag (none ⇒ no board row), the pad (none ⇒ nothing to lay it under) and every card. */
export interface BoardScene {
    padTag: PlaceTag | undefined;
    pad: BoardPadRect | null;
    cards: BoardCardScene[];
}

/**
 * What the board draws for the shell's places: the pad tagged for every board row (`sharedPlaceHandle`) and drawn even with
 * no card while it stands for one, and each card tagged for its row (`placeHandle`), banded in turn (`boardBands`).
 */
export function boardScene(
    site: Pick<WorkspaceSiteValue, 'places' | 'run' | 'placeAction'>,
    cards: readonly AgentWorldRow[],
    colors: ThemeColors,
    world: WorldColors | null,
): BoardScene {
    const board = rowsIn(site.places, 'board');
    const padTag = board.length ? sharedPlaceHandle(board, site) : undefined;
    const stands = placeRows<AgentWorldRow, Slot & { size: CardSize }>(cards, (count) => cardSlots(count).map((slot) => ({ ...slot, size: CARD_SIZE })),
        ({ x, z, width, depth }) => ({ x, z, size: { width, depth } }));
    const bands = boardBands(cards.length, colors, world);
    return {
        padTag,
        pad: boardPadFor(board.length, slottedCount(cards)),
        cards: cards.map((row, i) => ({
            key: row.id, tag: placeHandle(row), slot: { x: stands[i]!.x, z: stands[i]!.z }, size: stands[i]!.size, title: row.title, lines: cardLines(row.detail),
            tones: cardTones(colors, bands[i]!),
        })),
    };
}

export function BoardLayer({ colors, world }: WorldLayerProps) {
    const plane = useShapeGeometry(CARD_PLANE);
    const layer = usePlaceLayer();
    if (!layer) return null;
    const { pad, padTag, cards } = boardScene(layer.site, layer.places.cards, colors, world);
    if (!pad && !cards.length) return null;
    const sharpness = cardSharpness(cards.length);
    return <group scale={U}>
        {pad && <group userData={padTag}><BoardPad pad={pad} color={colors.plaza} /></group>}
        {cards.map((card) => <group key={card.key} userData={card.tag}>
            <BoardCard slot={card.slot} size={card.size} sharpness={sharpness} title={card.title} lines={card.lines} tones={card.tones} plane={plane} />
        </group>)}
    </group>;
}
