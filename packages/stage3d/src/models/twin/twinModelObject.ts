/** An embedded model as a three tree. Each call builds its own; drawing the same one again is a `clone()`, which shares everything. */

import { BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial } from 'three';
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

/** `onMaterial` hears which material stands for which, so a writer can add what three's material does not hold. */
export function twinModelObject(parts: TwinModelParts, onMaterial?: (made: MeshStandardMaterial, from: TwinMaterial) => void): Group {
  const root = new Group();
  const made = new Map<number, MeshStandardMaterial>();
  const meshes = parts.meshes.map((mesh) => {
    const from = parts.materials[mesh.material]!;
    let material = made.get(mesh.material);
    if (!material) {
      material = materialOf(from, mesh);
      made.set(mesh.material, material);
      onMaterial?.(material, from);
    }
    return { geometry: geometryOf(mesh), material };
  });
  const objects = parts.nodes.map((node) => {
    const shape = node.mesh === undefined ? undefined : meshes[node.mesh];
    const object = shape ? new Mesh(shape.geometry, shape.material) : new Group();
    object.name = node.name;
    object.position.fromArray(node.position);
    object.quaternion.fromArray(node.rotation);
    object.scale.fromArray(node.scale);
    return object;
  });
  parts.nodes.forEach((node, index) => (node.parent === null ? root : objects[node.parent]!).add(objects[index]!));
  return root;
}
