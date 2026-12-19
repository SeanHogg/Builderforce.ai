/**
 * The session diorama on the HQ's table (M:1702): a flat sheet, a block per board card in the card's colour. Pure: it takes
 * the bands and the sheet's face colour and reads no context; it lies at its parent's origin (the HQ room's `tableTop` slot).
 * Its name and opening are the board's own (the board's plate and its tagged cards), not drawn here.
 */

import { useShapeGeometry, type Shape } from '../worldShapes';
import { useCanvasTexture } from '../board/canvasTexture';
import { DIORAMA_TEXTURE, drawDiorama } from '../board/cardTexture';

/** The diorama's sheet (M:1702). */
const DIORAMA_SHEET: Shape = ['plane', 1.4, 0.88];

export interface DioramaProps {
    /** One band colour per board card, in the board's order (`boardBands`). */
    bands: readonly string[];
    /** The sheet's ground colour (a theme tone). */
    face: string;
}

export function Diorama({ bands, face }: DioramaProps) {
    const sheet = useShapeGeometry(DIORAMA_SHEET);
    const texture = useCanvasTexture(DIORAMA_TEXTURE.width, DIORAMA_TEXTURE.height, (ctx, w, h) => drawDiorama(ctx, w, h, bands, face), [face, ...bands].join('|'));
    return <mesh geometry={sheet} rotation-x={-Math.PI / 2}>
        <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>;
}
