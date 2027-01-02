/**
 * The icon on an installed app's tile (`REACH_MODELS.app`): the design system's own drawing of it, painted once into a texture. The
 * drawing is markup, so the browser reads it as a picture first; until it has, and where it cannot, the tile is blank.
 */

import { useEffect, useState } from 'react';
import { iconDef, iconName } from '@builderforce/design-system/react';
import { useCanvasTexture } from '../board/canvasTexture';
import { useShapeGeometry } from '../worldShapes';
import { APP_FACE } from './models/reachAndAccount';
import { TILE_TOP, type TownBuilding } from './townStands';

/** px of the texture: sharp on a tile that fills a third of the screen. */
const PIXELS = 256;
const STROKE = 1.8;

/** The icon as a document of its own, in one colour: a picture has no page to take `currentColor` from. */
export function iconPicture(icon: string, color: string): string {
    const def = iconDef(iconName(icon)) ?? iconDef('apps')!;
    const line = def.line ? ` stroke="${color}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${PIXELS}" height="${PIXELS}" viewBox="${def.viewBox}" fill="none" color="${color}"${line}>${def.body}</svg>`;
}

/** The picture once the browser has read it. */
function usePicture(markup: string): HTMLImageElement | null {
    const [read, setRead] = useState<{ markup: string; image: HTMLImageElement } | null>(null);
    useEffect(() => {
        const image = new Image();
        let wanted = true;
        image.onload = () => { if (wanted) setRead({ markup, image }); };
        image.onerror = () => { if (wanted) console.error('[agent-world] an app icon could not be drawn'); };
        image.src = `data:image/svg+xml,${encodeURIComponent(markup)}`;
        return () => { wanted = false; };
    }, [markup]);
    return read?.markup === markup ? read.image : null;
}

export function AppFace({ building: { x, y, z, scale, row }, color }: { building: TownBuilding; color: string }) {
    const markup = iconPicture(row.town.icon ?? 'apps', color), picture = usePicture(markup);
    const texture = useCanvasTexture(PIXELS, PIXELS, (ctx, w, h) => {
        const canvas = ctx as CanvasRenderingContext2D;
        canvas.clearRect(0, 0, w, h);
        if (picture) canvas.drawImage(picture, 0, 0, w, h);
    }, picture ? markup : '');
    const plane = useShapeGeometry(['plane', 1, 1]);
    if (!texture || !picture) return null;
    return <mesh geometry={plane} position={[x, y + (TILE_TOP + APP_FACE.y) * scale, z + APP_FACE.z * scale]} scale={APP_FACE.size * scale}>
        <meshBasicMaterial map={texture} transparent />
    </mesh>;
}
