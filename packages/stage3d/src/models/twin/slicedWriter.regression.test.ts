// @vitest-environment jsdom
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, SphereGeometry } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { afterEach, expect, it, vi } from 'vitest';
import { slicedWriter } from './slicedWriter';

afterEach(() => { vi.restoreAllMocks(); });

/** Shapes inside one another, some shared and some their own. */
function yard(): Scene {
  const shared = new BoxGeometry(1, 2, 3);
  const red = new MeshStandardMaterial({ color: 'red', name: 'Red' });
  const scene = new Scene();
  for (let row = 0; row < 5; row += 1) {
    const group = new Group();
    group.name = `Row ${row}`;
    group.position.set(row, 0, 0);
    const box = new Mesh(shared, red);
    box.userData = { asset: `A-${row}` };
    box.add(new Mesh(new SphereGeometry(row + 1, 6, 4), new MeshStandardMaterial({ roughness: row / 10 })));
    group.add(box);
    scene.add(group);
  }
  return scene;
}

it('regression: a file written with pauses is the same, byte for byte, as one written in one go', async () => {
  const scene = yard();
  const write = async (exporter: GLTFExporter) => new Uint8Array(await exporter.parseAsync(scene, { binary: true, trs: true, onlyVisible: false }) as ArrayBuffer);
  const plain = await write(new GLTFExporter());
  let looks = 0;
  // Each look at the clock finds the slice spent, so there is a pause before every node.
  vi.spyOn(Date, 'now').mockImplementation(() => (looks += 1) * 1_000);
  const sliced = await write(new GLTFExporter().register(slicedWriter()));
  expect(looks).toBeGreaterThanOrEqual(15);
  expect(sliced).toEqual(plain);
});
