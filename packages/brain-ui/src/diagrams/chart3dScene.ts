import type { Chart3dSpec } from './chartSpec';
import type { ThreeModule } from './loaders';

export interface SceneColors {
  series: string;
  axis: string;
}

/** The numeric extent of a spec's data on each axis (grid index for bar3d / surface x and y). */
export function extentOf(spec: Chart3dSpec): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const row of spec.data) for (const v of row) { min = Math.min(min, v); max = Math.max(max, v); }
  return min === max ? { min: min - 1, max: max + 1 } : { min, max };
}

/**
 * Build the scene for a spec inside a [-1, 1] box. Everything allocated is reachable from the
 * returned group, so `disposeGroup` frees it all.
 */
export function buildChart3dScene(THREE: ThreeModule, spec: Chart3dSpec, colors: SceneColors) {
  const group = new THREE.Group();
  const norm = (v: number, lo: number, hi: number) => ((v - lo) / (hi - lo || 1)) * 2 - 1;
  const mat = (opts: Record<string, unknown> = {}) => new THREE.MeshLambertMaterial({ color: new THREE.Color(colors.series), ...opts });

  if (spec.type === 'scatter3d') {
    const ex = [0, 1, 2].map((k) => {
      const vals = spec.data.map((p) => p[k]!);
      return { lo: Math.min(...vals), hi: Math.max(...vals) };
    });
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), mat(), spec.data.length);
    const m = new THREE.Matrix4();
    spec.data.forEach((p, i) => {
      m.setPosition(norm(p[0]!, ex[0]!.lo, ex[0]!.hi), norm(p[2]!, ex[2]!.lo, ex[2]!.hi), norm(p[1]!, ex[1]!.lo, ex[1]!.hi));
      mesh.setMatrixAt(i, m);
    });
    group.add(mesh);
  } else {
    const rows = spec.data.length;
    const cols = spec.data[0]!.length;
    const { min, max } = extentOf(spec);
    const lo = Math.min(0, min);
    const height = (v: number) => ((v - lo) / (max - lo || 1)) * 2;
    const px = (c: number) => (cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1);
    const pz = (r: number) => (rows === 1 ? 0 : (r / (rows - 1)) * 2 - 1);
    if (spec.type === 'bar3d') {
      const w = Math.min(2 / cols, 2 / rows) * 0.7;
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(), rows * cols);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      const pos = new THREE.Vector3();
      let i = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const h = Math.max(0.01, height(spec.data[r]![c]!));
          pos.set(px(c), -1 + h / 2, pz(r));
          scale.set(w, h, w);
          m.compose(pos, q, scale);
          mesh.setMatrixAt(i++, m);
        }
      }
      group.add(mesh);
    } else {
      const positions: number[] = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) positions.push(px(c), -1 + height(spec.data[r]![c]!), pz(r));
      const index: number[] = [];
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const a = r * cols + c;
          index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry, mat({ side: THREE.DoubleSide })));
      group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(colors.axis), wireframe: true, transparent: true, opacity: 0.35 })));
    }
  }

  const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2, 2, 2)), new THREE.LineBasicMaterial({ color: new THREE.Color(colors.axis), transparent: true, opacity: 0.5 }));
  group.add(box);
  return group;
}

type Disposable = { dispose?: () => void };

/** Free every geometry and material under `group`. */
export function disposeGroup(group: { traverse(cb: (o: unknown) => void): void }): void {
  group.traverse((o) => {
    const obj = o as { geometry?: Disposable; material?: Disposable | Disposable[]; dispose?: () => void };
    obj.geometry?.dispose?.();
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    mats.forEach((m) => m.dispose?.());
    obj.dispose?.();
  });
}
