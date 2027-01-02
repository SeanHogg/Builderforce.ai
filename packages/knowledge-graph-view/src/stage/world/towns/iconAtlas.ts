/**
 * Many icons in ONE texture: which cell of it each icon has, and the faces that show those cells as one list of triangles, so any
 * number of them is one draw. Pure.
 */

/** px no side of the texture goes over: every device that draws the World holds one of this size. */
export const ATLAS_MOST = 2048;
/** px an icon is painted in, the sharpest first: that is sharp on a tile that fills a third of the screen. */
export const ICON_SIZES = [256, 128, 64, 32] as const;
/** Kept clear round an icon, as a share of it, so that from afar no icon takes colour from the one beside it. */
const CLEAR = 1 / 32;

export interface IconAtlas {
    readonly columns: number;
    readonly rows: number;
    /** px an icon is painted in, and the side of its cell. */
    readonly icon: number;
    readonly cell: number;
    readonly width: number;
    readonly height: number;
}

/** The atlas for this many icons, each as sharp as all of them leave room for. */
export function iconAtlas(count: number): IconAtlas {
    const fits = (icon: number) => Math.floor(ATLAS_MOST / (icon * (1 + CLEAR * 2)));
    const icon = ICON_SIZES.find((size) => fits(size) ** 2 >= count) ?? ICON_SIZES[ICON_SIZES.length - 1]!;
    const held = Math.max(1, Math.min(count, fits(icon) ** 2)), columns = Math.ceil(Math.sqrt(held)), rows = Math.ceil(held / columns);
    const cell = icon * (1 + CLEAR * 2);
    return { columns, rows, icon, cell, width: columns * cell, height: rows * cell };
}

/** Where the `index`th icon is painted, px from the top left; null when the atlas has no cell for it. */
export function iconSpot({ columns, rows, icon, cell }: IconAtlas, index: number): { x: number; y: number } | null {
    if (index < 0 || index >= columns * rows) return null;
    const clear = (cell - icon) / 2;
    return { x: (index % columns) * cell + clear, y: Math.floor(index / columns) * cell + clear };
}

/** An upright square that faces south: its middle, its side, and which icon it shows. */
export interface IconFace { readonly x: number; readonly y: number; readonly z: number; readonly size: number; readonly icon: number }

export interface IconFaces { readonly position: Float32Array; readonly uv: Float32Array; readonly index: Uint32Array }

/** The faces joined into one list of triangles, each with its own icon on it. One whose icon has no cell is left out. */
export function iconFaces(atlas: IconAtlas, faces: readonly IconFace[]): IconFaces {
    const shown = faces.flatMap((face) => { const spot = iconSpot(atlas, face.icon); return spot ? [{ face, spot }] : []; });
    const position = new Float32Array(shown.length * 12), uv = new Float32Array(shown.length * 8), index = new Uint32Array(shown.length * 6);
    shown.forEach(({ face: { x, y, z, size }, spot }, i) => {
        const half = size / 2, west = spot.x / atlas.width, east = (spot.x + atlas.icon) / atlas.width;
        // A texture is read from its foot up.
        const top = 1 - spot.y / atlas.height, foot = 1 - (spot.y + atlas.icon) / atlas.height;
        position.set([x - half, y - half, z, x + half, y - half, z, x + half, y + half, z, x - half, y + half, z], i * 12);
        uv.set([west, foot, east, foot, east, top, west, top], i * 8);
        index.set([0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner), i * 6);
    });
    return { position, uv, index };
}
