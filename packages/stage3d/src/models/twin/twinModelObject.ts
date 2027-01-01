/** An embedded model as a three tree, as often as it is shown. */

import { BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { finish, type Steps } from '../mesh/steps';
import type { TwinMaterial, TwinMesh, TwinModelParts } from './twinModel';

function geometryOf(mesh: TwinMesh): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  if (mesh.normals) geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  if (mesh.uvs) geometry.setAttribute('uv', new BufferAttribute(mesh.uvs, 2));
  if (mesh.colors) geometry.setAttribute('color', new BufferAttribute(mesh.colors.values, mesh.colors.width));
  if (mesh.indices) geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  return geometry;
}

/** The material without its pictures: those are written as bytes (`twinMaterialWriter.ts`), never decoded and encoded again. */
function materialOf(material: TwinMaterial, mesh: TwinMesh): MeshStandardMaterial {
  const [r, g, b, opacity] = material.color;
  return new MeshStandardMaterial({
    name: material.name, color: new Color(r, g, b), opacity, metalness: material.metalness, roughness: material.roughness,
    emissive: new Color(...material.emissive), side: material.doubleSided ? DoubleSide : FrontSide, transparent: material.alpha === 'BLEND',
    alphaTest: material.alpha === 'MASK' ? material.alphaCutoff : 0, vertexColors: mesh.colors !== undefined, flatShading: mesh.normals === undefined,
  });
}

/**
 * Makes one tree after another of the same model, each in steps, all sharing its geometry and materials. `onMaterial` hears which
 * material stands for which, so a writer can add what three's material does not hold.
 */
export function twinModelBuilder(parts: TwinModelParts, onMaterial?: (made: MeshStandardMaterial, from: TwinMaterial) => void): () => Steps<Group> {
  const materials = new Map<number, MeshStandardMaterial>();
  const shapes = new Map<number, { geometry: BufferGeometry; material: MeshStandardMaterial }>();
  const materialFor = (mesh: TwinMesh): MeshStandardMaterial => {
    const known = materials.get(mesh.material);
    if (known) return known;
    const from = parts.materials[mesh.material]!;
    const material = materialOf(from, mesh);
    materials.set(mesh.material, material);
    onMaterial?.(material, from);
    return material;
  };
  const shapeAt = (index: number): { geometry: BufferGeometry; material: MeshStandardMaterial } => {
    const mesh = parts.meshes[index]!;
    const shape = shapes.get(index) ?? { geometry: geometryOf(mesh), material: materialFor(mesh) };
    shapes.set(index, shape);
    return shape;
  };
  return function* () {
    const root = new Group();
    const objects: Object3D[] = [];
    for (const node of parts.nodes) {
      const shape = node.mesh === undefined ? undefined : shapeAt(node.mesh);
      const object = shape ? new Mesh(shape.geometry, shape.material) : new Group();
      object.name = node.name;
      object.position.fromArray(node.position);
      object.quaternion.fromArray(node.rotation);
      object.scale.fromArray(node.scale);
      // A parent always comes before its children.
      (node.parent === null ? root : objects[node.parent]!).add(object);
      objects.push(object);
      yield;
    }
    return root;
  };
}

/** One tree, at once. */
export const twinModelObject = (parts: TwinModelParts): Group => finish(twinModelBuilder(parts)());
