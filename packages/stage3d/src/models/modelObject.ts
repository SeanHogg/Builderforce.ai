/** What every model needs once it is a three tree: where it stands, how big it is, and giving its memory back. */

import { Box3, Group, Texture, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { ModelRefused } from './modelLimits';

/** What to do to a model so it stands on y = 0, centred on its origin, at the wanted size. */
export interface ModelRest {
  /** Width × height × depth once placed. */
  size: [number, number, number];
  position: [number, number, number];
  scale: number;
}

/** Measure every vertex where it really is (a turned part's own box would be too big). `fit`: metres its largest side must be. */
export function modelRest(object: Object3D, fit: number | null = null): ModelRest {
  const box = new Box3().setFromObject(object, true);
  const size = box.getSize(new Vector3());
  const largest = Math.max(size.x, size.y, size.z);
  if (box.isEmpty() || !Number.isFinite(largest) || largest <= 0) throw new ModelRefused('no-geometry');
  const scale = fit === null ? 1 : fit / largest;
  const centre = box.getCenter(new Vector3());
  return {
    size: [size.x * scale, size.y * scale, size.z * scale],
    // `0 -` rather than a minus sign, so a centred model stands on 0 and not on -0.
    position: [0 - centre.x * scale, 0 - box.min.y * scale, 0 - centre.z * scale],
    scale,
  };
}

/** The model in a group of its own, at rest. */
export function atRest(object: Object3D, { position, scale }: ModelRest): Group {
  const placed = new Group();
  placed.position.fromArray(position);
  placed.scale.setScalar(scale);
  placed.add(object);
  return new Group().add(placed);
}

interface Drawn {
  geometry?: BufferGeometry;
  material?: Material | Material[];
  skeleton?: { dispose: () => void };
}

/** Free every geometry, material and texture under `object`, each once. */
export function disposeModel(object: Object3D): void {
  const owned = new Set<{ dispose: () => void }>();
  object.traverse((child) => {
    const { geometry, material, skeleton } = child as Object3D & Drawn;
    if (geometry) owned.add(geometry);
    if (skeleton) owned.add(skeleton);
    for (const one of Array.isArray(material) ? material : material ? [material] : []) {
      owned.add(one);
      for (const value of Object.values(one)) if (value instanceof Texture) owned.add(value);
    }
  });
  for (const thing of owned) thing.dispose();
}
