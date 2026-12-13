import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, render } from '@testing-library/react';
import { OrthographicCamera, PerspectiveCamera } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { StageViewport, useRigFrame, type RigFrame } from '@builderforce/stage3d/stage';
import type { RigController, RigPose } from '@builderforce/stage3d/kit';

type Frame = (state: unknown, delta: number) => void;
const store = vi.hoisted(() => ({
  camera: undefined as unknown,
  frames: new Set<Frame>(),
  set: vi.fn((patch: { camera: unknown }) => { store.camera = patch.camera; }),
}));

vi.mock('@react-three/fiber', async () => {
  const { useLayoutEffect } = await import('react');
  return {
    Canvas: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useThree: <T,>(select: (state: unknown) => T) => select({ camera: store.camera, get: () => ({ camera: store.camera }), set: store.set }),
    useFrame: (frame: Frame) => {
      useLayoutEffect(() => {
        store.frames.add(frame);
        return () => { store.frames.delete(frame); };
      }, [frame]);
    },
  };
});
vi.mock('@react-three/drei', () => ({ OrbitControls: () => null }));

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const source = (relative: string): string => readFileSync(path.join(REPO, relative), 'utf8');

describe('regression: ONE stage for every surface', () => {
  it('the knowledge graph and a frontend surface both mount stage3d\'s StageViewport, and none owns a Canvas or orbit controls', () => {
    const surfaces = [
      'packages/knowledge-graph-view/src/stage/Stage.tsx',
      'frontend/src/components/creation-canvas/CanvasRoomSurface.tsx',
      'frontend/src/components/creation-canvas/world3d/WorldViewport.tsx',
      'frontend/src/components/creation-canvas/model3d/Model3dViewport.tsx',
    ];
    for (const file of surfaces) {
      const text = source(file);
      expect(text, file).toMatch(/import \{[^}]*\bStageViewport\b[^}]*\} from '@builderforce\/stage3d(\/stage)?'/);
      expect(text, file).toContain('<StageViewport');
      expect(text, file).not.toMatch(/<Canvas[\s>]/);
      expect(text, file).not.toMatch(/\bOrbitControls\b/);
    }
    // drei loads lazily inside the rig's orbit and walk modes, so the graph's `ground` mode never pulls it.
    expect(source('packages/stage3d/src/StageCameraRig.tsx')).not.toMatch(/from '@react-three\/drei'/);
    expect(source('packages/stage3d/src/StageCameraRig.tsx')).toContain("import('./StageOrbitControls')");
    // Scene3D is content inside WorldViewport's StageViewport: it owns neither another root nor the orbit camera.
    const scene = source('frontend/src/components/creation-canvas/world3d/Scene3D.tsx');
    expect(scene).not.toMatch(/<Canvas[\s>]/);
    expect(scene).not.toMatch(/\bOrbitControls\b/);
  });

  it('the graph\'s RigController is driven by the stage rig\'s ground mode: it ticks, poses and swaps the camera', () => {
    const ortho = new OrthographicCamera();
    store.camera = ortho;
    const pose = (projection: RigPose['projection']): RigPose => ({
      projection, position: [0, 500, 0], target: [0, 0, 0], up: [0, 0, -1], zoom: 2, fov: 35,
    });
    let current = pose('orthographic');
    const controller = {
      width: 800, height: 600,
      currentOrbit: { distance: 1000 },
      tick: vi.fn(() => true),
      pose: () => current,
    } as unknown as RigController;
    let seen: { current: RigFrame } | null = null;
    function Reader() { seen = useRigFrame(); return null; }
    render(<StageViewport view={{ mode: 'ground', controller }}><Reader /></StageViewport>);
    const run = () => act(() => { for (const frame of store.frames) frame({}, 0.016); });

    run();
    expect(controller.tick).toHaveBeenCalledTimes(1);
    expect(seen!.current.moving).toBe(true);
    expect(seen!.current.camera).toBe(ortho);
    expect(ortho.zoom).toBe(2);
    expect(store.set).not.toHaveBeenCalled();

    current = pose('perspective');
    run();
    expect(seen!.current.camera).toBeInstanceOf(PerspectiveCamera);
    expect(store.set).toHaveBeenCalledTimes(1);
    expect(store.camera).toBe(seen!.current.camera);
  });

  it('a failure inside the rig is handed to the scene, not swallowed', () => {
    store.camera = new OrthographicCamera();
    const controller = { width: 1, height: 1, currentOrbit: { distance: 1 }, tick: () => { throw new Error('rig broke'); }, pose: () => null } as unknown as RigController;
    let seen: { current: RigFrame } | null = null;
    function Reader() { seen = useRigFrame(); return null; }
    render(<StageViewport view={{ mode: 'ground', controller }}><Reader /></StageViewport>);
    act(() => { for (const frame of store.frames) frame({}, 0.016); });
    expect(seen!.current.error?.message).toBe('rig broke');
  });
});
