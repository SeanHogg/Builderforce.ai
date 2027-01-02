/**
 * The icons on the tiles of a town's installed apps (`REACH_MODELS.app`): the design system's own drawings of them, painted into ONE
 * texture (`iconAtlas.ts`) and drawn as ONE mesh, however many apps there are. A drawing is markup, so the browser reads it as a
 * picture first; until it has, and where it cannot, the tile is blank.
 */

import { useEffect, useMemo, useState } from 'react';
import { BufferAttribute, BufferGeometry } from 'three';
import { iconDef, iconName } from '@builderforce/design-system/react';
import { useCanvasTexture } from '../board/canvasTexture';
import { ICON_SIZES, iconAtlas, iconFaces, iconSpot } from './iconAtlas';
import { APP_FACE } from './models/reachAndAccount';
import { TILE_TOP, type TownBuilding } from './townStands';

const PIXELS = ICON_SIZES[0];
const STROKE = 1.8;

/** The icon as a document of its own, in one colour: a picture has no page to take `currentColor` from. */
export function iconPicture(icon: string, color: string): string {
    const def = iconDef(iconName(icon)) ?? iconDef('apps')!;
    const line = def.line ? ` stroke="${color}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${PIXELS}" height="${PIXELS}" viewBox="${def.viewBox}" fill="none" color="${color}"${line}>${def.body}</svg>`;
}

/** The picture once the browser has read it; null, and reported, when it cannot. */
const readPicture = (markup: string): Promise<HTMLImageElement | null> => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => { console.error('[agent-world] an app icon could not be drawn'); resolve(null); };
    image.src = `data:image/svg+xml,${encodeURIComponent(markup)}`;
});

/** The icons that have been read, each once, in the order of their cells. */
interface ReadIcons { key: string; icons: readonly string[]; pictures: readonly (HTMLImageElement | null)[] }

/** The pictures of these icons, all at once. While others are read the last ones stay, so an app that is added blanks no other. */
function usePictures(icons: readonly string[], color: string): ReadIcons | null {
    const [read, setRead] = useState<ReadIcons | null>(null);
    const key = [color, ...icons].join('|');
    useEffect(() => {
        let wanted = true;
        void Promise.all(icons.map((icon) => readPicture(iconPicture(icon, color)))).then((pictures) => { if (wanted) setRead({ key, icons, pictures }); });
        return () => { wanted = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    return read;
}

const iconOf = ({ row }: TownBuilding): string => row.town.icon ?? 'apps';

function Faces({ apps, read: { key, icons, pictures } }: { apps: readonly TownBuilding[]; read: ReadIcons }) {
    const atlas = useMemo(() => iconAtlas(icons.length), [icons]);
    const texture = useCanvasTexture(atlas.width, atlas.height, (ctx, w, h) => {
        const canvas = ctx as CanvasRenderingContext2D;
        canvas.clearRect(0, 0, w, h);
        pictures.forEach((picture, i) => {
            const spot = iconSpot(atlas, i);
            if (picture && spot) canvas.drawImage(picture, spot.x, spot.y, atlas.icon, atlas.icon);
        });
    }, key);
    const geometry = useMemo(() => {
        const { position, uv, index } = iconFaces(atlas, apps.map((app) => ({
            x: app.x, y: app.y + (TILE_TOP + APP_FACE.y) * app.scale, z: app.z + APP_FACE.z * app.scale, size: APP_FACE.size * app.scale, icon: icons.indexOf(iconOf(app)),
        })));
        const made = new BufferGeometry();
        made.setAttribute('position', new BufferAttribute(position, 3));
        made.setAttribute('uv', new BufferAttribute(uv, 2));
        made.setIndex(new BufferAttribute(index, 1));
        made.computeBoundingSphere();
        return made;
    }, [atlas, apps, icons]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    if (!texture) return null;
    // The clear part of one icon must not hide another behind it: the tiles themselves hide what they stand in front of.
    return <mesh name="app-icons" geometry={geometry}>
        <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>;
}

/** Keep `apps` between renders: another list is laid out again. */
export function AppFaces({ apps, color }: { apps: readonly TownBuilding[]; color: string }) {
    const icons = useMemo(() => [...new Set(apps.map(iconOf))].sort(), [apps]), read = usePictures(icons, color);
    return read ? <Faces apps={apps} read={read} /> : null;
}
