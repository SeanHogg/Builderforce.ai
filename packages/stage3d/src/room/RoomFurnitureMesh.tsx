/*
 * No `'use client'` — mounted only inside surfaces reached through a
 * `dynamic(..., { ssr: false })` import, since WebGL has no server-side render.
 */
import type { ReactNode } from 'react';
import {
  ROOM_FURNITURE_SPECS, type RoomFurniture, type RoomFurnitureKind,
} from '@builderforce/creation-canvas-contract';
import { FURNITURE_ROLE } from './furnitureRole';
import type { RoomPalette } from './roomSeating';
import { SurfacePanel } from './SurfacePanel';
import { METAL_SURFACE, WORLD_SURFACE } from '../kit/surface';

/**
 * ONE PIECE OF FURNITURE — the mesh a `RoomFurniture` is, picked from its kind.
 *
 * The single place "what does each kind look like" is decided, the way `PropMesh`
 * is for a world's props: adding a kind is one entry in `ROOM_FURNITURE_SPECS`
 * (what it MEANS — seats, rests, solid) and one shape here (what it LOOKS like).
 * Every shape is built from the piece's own dimensions (footprint × scale), so a
 * stretched table is a longer table rather than a thicker one.
 *
 * Local frame: the piece stands on y = 0 and faces −Z, so a chair's back is on +Z
 * and a person sat on it looks toward −Z. A wall-mounted piece is the exception —
 * its origin is its CENTRE (it hangs at a height) and its picture faces +Z, into
 * the room from the wall behind it.
 *
 * Presentational: it is handed the palette and draws; the room decides where.
 */

type Dims = { w: number; h: number; d: number };
/** One material: its colour and the stage's finish (`WORLD_SURFACE`, or bare metal). */
interface Paint { color: string; roughness: number; metalness: number }
type Shape = (dims: Dims, body: Paint, trim: Paint) => ReactNode;

function Box({ size, at, paint }: { size: [number, number, number]; at: [number, number, number]; paint: Paint }) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial {...paint} />
    </mesh>
  );
}

function Legs({ w, d, h, paint, inset = 0.06, thick = 0.05 }: Dims & { paint: Paint; inset?: number; thick?: number }) {
  const x = w / 2 - inset;
  const z = d / 2 - inset;
  return (
    <>
      {([[-x, -z], [x, -z], [-x, z], [x, z]] as const).map(([lx, lz]) => (
        <Box key={`${lx}:${lz}`} size={[thick, h, thick]} at={[lx, h / 2, lz]} paint={paint} />
      ))}
    </>
  );
}

const TOP = 0.06;
/** How much of its own colour a screen gives off with no picture on it (M:1660). */
const SCREEN_GLOW = 0.35;

const SHAPES: Readonly<Record<Exclude<RoomFurnitureKind, 'model' | 'whiteboard' | 'screen' | 'poster'>, Shape>> = {
  tableRound: ({ w, h }, body, trim) => (
    <>
      <mesh position={[0, h - TOP / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[w / 2, w / 2, TOP, 40]} />
        <meshStandardMaterial {...body} />
      </mesh>
      <mesh position={[0, (h - TOP) / 2, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.34, h - TOP, 20]} />
        <meshStandardMaterial {...trim} />
      </mesh>
    </>
  ),
  tableLong: ({ w, h, d }, body, trim) => <>
    <Box size={[w, TOP, d]} at={[0, h - TOP / 2, 0]} paint={body} />
    <Legs w={w} d={d} h={h - TOP} paint={trim} inset={0.3} thick={0.09} />
  </>,
  desk: ({ w, h, d }, body, trim) => <>
    <Box size={[w, TOP, d]} at={[0, h - TOP / 2, 0]} paint={body} />
    <Legs w={w} d={d} h={h - TOP} paint={trim} />
  </>,
  counter: ({ w, h, d }, body, trim) => <>
    <Box size={[w, h - TOP, d * 0.94]} at={[0, (h - TOP) / 2, 0]} paint={body} />
    <Box size={[w, TOP, d]} at={[0, h - TOP / 2, 0]} paint={trim} />
  </>,
  chair: ({ w, h, d }, body, trim) => {
    const seat = h * 0.5;
    return <>
      <Box size={[w, 0.06, d]} at={[0, seat, 0]} paint={body} />
      <Box size={[w, h - seat, 0.06]} at={[0, seat + (h - seat) / 2, d / 2 - 0.03]} paint={body} />
      <Legs w={w} d={d} h={seat} paint={trim} thick={0.04} />
    </>;
  },
  stool: ({ w, h }, body, trim) => <>
    <mesh position={[0, h - 0.03, 0]} castShadow><cylinderGeometry args={[w / 2, w / 2, 0.06, 24]} /><meshStandardMaterial {...body} /></mesh>
    <mesh position={[0, (h - 0.06) / 2, 0]} castShadow><cylinderGeometry args={[0.04, 0.12, h - 0.06, 12]} /><meshStandardMaterial {...trim} /></mesh>
  </>,
  sofa: ({ w, h, d }, body) => {
    const base = h * 0.52;
    return <>
      <Box size={[w, base, d]} at={[0, base / 2, 0]} paint={body} />
      <Box size={[w, h - base, 0.22]} at={[0, base + (h - base) / 2, d / 2 - 0.11]} paint={body} />
      <Box size={[0.18, base + 0.14, d]} at={[-w / 2 + 0.09, (base + 0.14) / 2, 0]} paint={body} />
      <Box size={[0.18, base + 0.14, d]} at={[w / 2 - 0.09, (base + 0.14) / 2, 0]} paint={body} />
    </>;
  },
  partition: ({ w, h, d }, body) => <Box size={[w, h, d]} at={[0, h / 2, 0]} paint={body} />,
  shelf: ({ w, h, d }, body) => <>
    <Box size={[0.04, h, d]} at={[-w / 2 + 0.02, h / 2, 0]} paint={body} />
    <Box size={[0.04, h, d]} at={[w / 2 - 0.02, h / 2, 0]} paint={body} />
    {[0.02, 0.35, 0.68, 0.98].map((f) => <Box key={f} size={[w, 0.03, d]} at={[0, h * f, 0]} paint={body} />)}
  </>,
  fridge: ({ w, h, d }, body, trim) => <>
    <Box size={[w, h, d]} at={[0, h / 2, 0]} paint={body} />
    <Box size={[0.03, h * 0.3, 0.03]} at={[w / 2 - 0.1, h * 0.62, -d / 2 - 0.02]} paint={trim} />
  </>,
  plant: ({ w, h }, body, trim) => <>
    <mesh position={[0, 0.18, 0]} castShadow><cylinderGeometry args={[w * 0.38, w * 0.28, 0.36, 16]} /><meshStandardMaterial {...trim} /></mesh>
    <mesh position={[0, 0.36 + (h - 0.36) / 2, 0]} castShadow><sphereGeometry args={[Math.max(w / 2, (h - 0.36) / 2), 16, 12]} /><meshStandardMaterial {...body} /></mesh>
  </>,
  lamp: ({ w, h }, body, trim) => <>
    <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[w / 2, w / 2, 0.04, 16]} /><meshStandardMaterial {...trim} /></mesh>
    <mesh position={[0, h / 2, 0]}><cylinderGeometry args={[0.02, 0.02, h, 8]} /><meshStandardMaterial {...trim} /></mesh>
    <mesh position={[0, h - 0.12, 0]}><coneGeometry args={[w / 2, 0.26, 16, 1, true]} /><meshStandardMaterial {...body} emissive={body.color} emissiveIntensity={0.6} /></mesh>
  </>,
  rug: ({ w, h, d }, body) => (
    <mesh position={[0, h / 2 + 0.004, 0]} receiveShadow>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial {...body} />
    </mesh>
  ),
};

/** The stage's matte finish in `color` (the mockup's `mat(color)`). */
const matte = (color: string): Paint => ({ color, ...WORLD_SURFACE });

/** A piece's second material: a counter's top, a plant's pot, a screen's bezel, else the bare metal of its legs, post, handle or frame. */
function trimPaint(kind: RoomFurnitureKind, palette: RoomPalette): Paint {
  if (kind === 'counter') return matte(palette.worktop);
  if (kind === 'plant') return matte(palette.pot);
  if (kind === 'screen') return matte(palette.bezel);
  return { color: palette.metal, ...METAL_SURFACE };
}

/** The dimensions a piece is drawn at. Exported so its collider matches its mesh. */
export function furnitureDims(item: RoomFurniture): Dims {
  const [w, h, d] = ROOM_FURNITURE_SPECS[item.kind].footprint;
  return { w: w * item.scale[0], h: h * item.scale[1], d: d * item.scale[2] };
}

/** What the host's model loader is asked to draw for an uploaded `model` piece. */
export interface RoomFurnitureModelArgs {
  model: NonNullable<RoomFurniture['model']>;
  color: string;
  /** Shown while the file loads, and instead of it when it holds nothing drawable. */
  fallback: ReactNode;
  /** Metres its largest side is fitted to. */
  size: number;
}

/** Draw an uploaded model. The host owns fetching and parsing it; absent ⇒ the placeholder box. */
export type RenderFurnitureModel = (args: RoomFurnitureModelArgs) => ReactNode;

export interface RoomFurnitureMeshProps {
  item: RoomFurniture;
  palette: RoomPalette;
  /** Drawn with the designer's selection ring under it. */
  selected?: boolean;
  renderModel?: RenderFurnitureModel | undefined;
}

export function RoomFurnitureMesh({ item, palette, selected = false, renderModel }: RoomFurnitureMeshProps) {
  const spec = ROOM_FURNITURE_SPECS[item.kind];
  const dims = furnitureDims(item);
  const color = item.color ?? spec.color ?? palette[FURNITURE_ROLE[item.kind]];
  const paint = matte(color);
  const trim = trimPaint(item.kind, palette);

  let body: ReactNode;
  if (spec.wallMounted) {
    // A board on the wall: a frame, and its face (a picture when it has one).
    body = <>
      <Box size={[dims.w + 0.06, dims.h + 0.06, Math.max(0.02, dims.d)]} at={[0, 0, 0]} paint={trim} />
      <SurfacePanel width={dims.w} height={dims.h} color={color} imageUrl={item.imageUrl} fit="contain" offset={dims.d / 2 + 0.004}
        {...(item.kind === 'screen' ? { glow: SCREEN_GLOW } : {})} />
    </>;
  } else if (item.kind === 'model') {
    const size = Math.max(dims.w, dims.h, dims.d);
    const placeholder = <Box size={[dims.w, dims.h, dims.d]} at={[0, dims.h / 2, 0]} paint={paint} />;
    body = item.model && renderModel
      ? renderModel({ model: item.model, color, fallback: placeholder, size })
      : placeholder;
  } else {
    body = SHAPES[item.kind as keyof typeof SHAPES](dims, paint, trim);
  }

  return (
    <group position={item.position} rotation={[0, item.yaw, 0]}>
      {body}
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, spec.wallMounted ? -dims.h / 2 - 0.02 : 0.015, 0]}>
          <ringGeometry args={[Math.max(dims.w, dims.d) * 0.55, Math.max(dims.w, dims.d) * 0.55 + 0.06, 40]} />
          <meshBasicMaterial color="#3b82f6" toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
