/**
 * A twin as a clean three tree in metres, built from the plain data alone, never from what is on the screen: the ground, a group per
 * level at its height, a group per piece in the one it stands in, and in each its shape. A piece's own stretch is on its shape only,
 * so a nested piece is not stretched with it, as in the room itself.
 */

import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Scene, SphereGeometry,
  type BufferGeometry, type Object3D,
} from 'three';
import { furnitureDims, furnitureFace, furniturePaints, furnitureParts, type FurniturePaint, type FurniturePart } from '../../room/furnitureShapes';
import type { RoomPalette } from '../../room/roomSeating';
import { WORLD_SURFACE } from '../../kit/surface';
import type { TwinDocument, TwinPiece } from './twinDocument';
import { TWIN_EXTRAS, TWIN_FORMAT, TWIN_VERSION, type TwinNodeExtras, type TwinSceneExtras } from './twinFile';
import type { MaterialSources } from './twinMaterialWriter';
import { twinModelObject } from './twinModelObject';

const marked = <T extends Object3D>(object: T, extras: TwinNodeExtras | TwinSceneExtras): T => {
  object.userData = { [TWIN_EXTRAS]: extras };
  return object;
};

/** Makes each distinct thing once: four hundred chairs are one chair's mesh in the file. */
function once<T>(): (key: string, make: () => T) => T {
  const made = new Map<string, T>();
  return (key, make) => {
    const known = made.get(key) ?? make();
    made.set(key, known);
    return known;
  };
}

function solidGeometry(part: FurniturePart): BufferGeometry {
  switch (part.shape) {
    case 'box': return new BoxGeometry(...part.size);
    case 'cylinder': return new CylinderGeometry(...part.radii, part.height, part.sides);
    case 'cone': return new ConeGeometry(part.radius, part.height, part.sides, 1, true);
    case 'sphere': return new SphereGeometry(part.radius, 16, 12);
  }
}

/** How thick the ground is, in metres. */
const GROUND = 0.05;

/** Builds the shapes of built-in furniture. */
function furnitureBuilder(palette: RoomPalette) {
  const geometry = once<BufferGeometry>();
  const material = once<MeshStandardMaterial>();
  const painted = ({ color, roughness, metalness }: FurniturePaint, glow = 0, bothSides = false) =>
    material([color, roughness, metalness, glow, bothSides].join('|'), () => new MeshStandardMaterial({
      color, roughness, metalness, emissive: new Color(color).multiplyScalar(glow), side: bothSides ? DoubleSide : FrontSide,
    }));

  const at = (mesh: Mesh, [x, y, z]: readonly [number, number, number]): Mesh => {
    mesh.position.set(x, y, z);
    return mesh;
  };
  return {
    ground: ({ width, depth, color }: NonNullable<TwinDocument['room']>['floor']): Mesh =>
      // Just under the floor line, so what stands on it is not buried.
      at(new Mesh(new BoxGeometry(width, GROUND, depth), painted({ color: color ?? palette.floor, ...WORLD_SURFACE })), [0, -GROUND / 2, 0]),
    shape: (piece: TwinPiece): Mesh[] => {
      const dims = furnitureDims(piece);
      const paints = furniturePaints(piece, palette);
      const face = furnitureFace(piece.kind, dims);
      const solids = furnitureParts(piece.kind, dims).map((part) => {
        const solid = JSON.stringify({ ...part, at: null, paint: null, shadow: null, glow: null });
        return at(new Mesh(geometry(solid, () => solidGeometry(part)), painted(paints[part.paint], part.glow, part.shape === 'cone')), part.at);
      });
      if (!face) return solids;
      const plane = geometry(`plane|${dims.w}|${dims.h}`, () => new PlaneGeometry(dims.w, dims.h));
      return [...solids, at(new Mesh(plane, painted(paints.body, face.glow, true)), [0, 0, face.offset])];
    },
  };
}

/** Builds each embedded model once; every further use shares its geometry and materials. */
function modelBuilder(twin: TwinDocument, sources: MaterialSources) {
  const models = new Map(twin.models.map((model) => [model.id, model]));
  const object = once<Group>();
  return (piece: TwinPiece): Group | null => {
    const model = piece.mesh === undefined ? undefined : models.get(piece.mesh);
    if (!model) return null;
    const body = object(model.id, () => twinModelObject(model, (made, material) => { sources.set(made, { material, images: model.images }); })).clone();
    body.name = model.name;
    body.scale.fromArray(piece.scale);
    return marked(body, { model: model.id });
  };
}

/** The tree, and what its embedded materials stand for. The twin's nesting must be sound (`withSoundRoomStructure`). */
export function twinScene(twin: TwinDocument, palette: RoomPalette): { scene: Scene; sources: MaterialSources } {
  const sources: MaterialSources = new Map();
  const furniture = furnitureBuilder(palette);
  const modelOf = modelBuilder(twin, sources);
  const { pieces, models, ...rest } = twin;
  const scene = marked(new Scene(), {
    format: TWIN_FORMAT, version: TWIN_VERSION, ...rest, models: models.map(({ id, name, size }) => ({ id, name, size })),
  });
  scene.name = twin.name;
  if (twin.room) scene.add(furniture.ground(twin.room.floor));

  const levels = new Map(twin.levels.map((level) => {
    const group = marked(new Group(), { level: level.id });
    group.name = level.name;
    group.position.y = level.elevation;
    scene.add(group);
    return [level.id, group] as const;
  }));
  const groups = new Map(pieces.map((piece, order) => {
    const group = marked(new Group(), { piece, order });
    group.name = piece.name ?? piece.id;
    group.position.fromArray(piece.position);
    group.rotation.y = piece.yaw;
    const model = modelOf(piece);
    group.add(...(model ? [model] : furniture.shape(piece)));
    return [piece.id, group] as const;
  }));
  for (const piece of pieces) {
    const inside = piece.parentId === undefined ? levels.get(piece.levelId ?? '') : groups.get(piece.parentId);
    (inside ?? scene).add(groups.get(piece.id)!);
  }
  return { scene, sources };
}
