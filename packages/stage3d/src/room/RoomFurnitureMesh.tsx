/*
 * No `'use client'` — mounted only inside surfaces reached through a
 * `dynamic(..., { ssr: false })` import, since WebGL has no server-side render.
 */
import type { ReactNode } from 'react';
import type { RoomFurniture } from '@builderforce/creation-canvas-contract';
import { furnitureDims, furnitureFace, furniturePaints, furnitureParts, type FurniturePaint, type FurniturePart } from './furnitureShapes';
import type { RoomPalette } from './roomSeating';
import { SurfacePanel } from './SurfacePanel';

/**
 * ONE PIECE OF FURNITURE — the mesh a `RoomFurniture` is, picked from its kind. What a kind looks like is data
 * (`furnitureShapes.ts`); this draws it. Presentational: it is handed the palette and draws; the room decides where.
 */

function SolidGeometry({ part }: { part: FurniturePart }) {
  switch (part.shape) {
    case 'box': return <boxGeometry args={part.size} />;
    case 'cylinder': return <cylinderGeometry args={[...part.radii, part.height, part.sides]} />;
    case 'cone': return <coneGeometry args={[part.radius, part.height, part.sides, 1, true]} />;
    case 'sphere': return <sphereGeometry args={[part.radius, 16, 12]} />;
  }
}

function PartMesh({ part, paint }: { part: FurniturePart; paint: FurniturePaint }) {
  const { shadow } = part;
  return (
    <mesh position={part.at} castShadow={shadow === undefined || shadow === 'casts'} receiveShadow={shadow === undefined || shadow === 'receives'}>
      <SolidGeometry part={part} />
      <meshStandardMaterial {...paint} {...(part.glow === undefined ? {} : { emissive: paint.color, emissiveIntensity: part.glow })} />
    </mesh>
  );
}

/** What the host is asked to draw for an uploaded `model` piece. */
export interface RoomFurnitureModelArgs {
  model: NonNullable<RoomFurniture['model']>;
  /** What the piece is painted with, for a file that carries no materials. */
  paint: FurniturePaint;
  /** Shown while the file loads, and instead of it when it cannot be drawn. */
  fallback: ReactNode;
  /** The piece's own stretch: the model's real size times this. */
  scale: [number, number, number];
  /** How high the fallback stands, so a word about it can stand on top. */
  height: number;
}

/** Draw an uploaded model (`uploadedModelRenderer`). Absent: the placeholder box. */
export type RenderFurnitureModel = (args: RoomFurnitureModelArgs) => ReactNode;

export interface RoomFurnitureMeshProps {
  item: RoomFurniture;
  palette: RoomPalette;
  /** Drawn with the designer's selection ring under it. */
  selected?: boolean;
  renderModel?: RenderFurnitureModel | undefined;
}

export function RoomFurnitureMesh({ item, palette, selected = false, renderModel }: RoomFurnitureMeshProps) {
  const dims = furnitureDims(item);
  const paints = furniturePaints(item, palette);
  const face = furnitureFace(item.kind, dims);
  const solids = furnitureParts(item.kind, dims).map((part, index) => <PartMesh key={index} part={part} paint={paints[part.paint]} />);
  return (
    <group position={item.position} rotation={[0, item.yaw, 0]}>
      {item.model && renderModel
        ? renderModel({ model: item.model, paint: paints.body, fallback: solids, scale: item.scale, height: dims.h })
        : solids}
      {face && (
        <SurfacePanel width={dims.w} height={dims.h} color={paints.body.color} imageUrl={item.imageUrl} fit="contain" offset={face.offset}
          {...(face.glow === undefined ? {} : { glow: face.glow })} />
      )}
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, face ? -dims.h / 2 - 0.02 : 0.015, 0]}>
          <ringGeometry args={[Math.max(dims.w, dims.d) * 0.55, Math.max(dims.w, dims.d) * 0.55 + 0.06, 40]} />
          <meshBasicMaterial color="#3b82f6" toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
