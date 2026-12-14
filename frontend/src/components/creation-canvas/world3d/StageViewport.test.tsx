import { useLayoutEffect } from 'react';
import { act, render } from '@testing-library/react';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { StageViewport, useStageWalker, type WalkerPort } from '@builderforce/stage3d';

type Frame = (state: { invalidate: () => void }, delta: number) => void;
const stage = vi.hoisted(() => ({
  camera: undefined as PerspectiveCamera | undefined,
  orbitCamera: undefined as PerspectiveCamera | undefined,
  enabled: false,
  frames: new Set<Frame>(),
  invalidate: vi.fn(),
}));

vi.mock('@react-three/fiber', async () => {
  const { useLayoutEffect } = await import('react');
  return {
    Canvas: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useThree: <T,>(select: (state: { camera: PerspectiveCamera }) => T) => select({ camera: stage.camera! }),
    useFrame: (frame: Frame) => {
      useLayoutEffect(() => {
        stage.frames.add(frame);
        return () => { stage.frames.delete(frame); };
      }, [frame]);
    },
  };
});

vi.mock('../../../../../packages/stage3d/src/StageOrbitControls', async () => {
  const { useLayoutEffect } = await import('react');
  return {
    default: function MockStageOrbitControls({ camera, enabled }: { camera: PerspectiveCamera; enabled: boolean }) {
      useLayoutEffect(() => {
        stage.orbitCamera = camera;
        stage.enabled = enabled;
      }, [camera, enabled]);
      return null;
    },
  };
});

function registerFrame(delta: number) {
  act(() => {
    for (const frame of stage.frames) frame({ invalidate: stage.invalidate }, delta);
  });
}

it('drives a room walker without losing its orbit and blends back on exit', async () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 3, 6);
  stage.camera = camera;
  const orbit = {
    target: [0, 1, 0] as [number, number, number], minDistance: 1,
    maxDistance: 14, minPolarAngle: 0.25, maxPolarAngle: 1.5,
  };
  const walkPose = { position: new Vector3(6, 2, -3), orientation: new Quaternion() };
  const walker = vi.fn<WalkerPort>(() => walkPose);
  function Walker() {
    const port = useStageWalker();
    useLayoutEffect(() => {
      if (!port) return;
      port.current = walker;
      return () => { port.current = null; };
    }, [port]);
    return null;
  }
  const view = (mode: 'orbit' | 'walk', dragging = false) => (
    <StageViewport view={{ mode, orbit: { ...orbit, enabled: !dragging } }}>
      <div data-testid="room-scene" />
      {mode === 'walk' && <Walker />}
    </StageViewport>
  );
  const screen = render(view('orbit'));
  // The rig loads the room orbit input lazily: wait for them to mount.
  await vi.waitFor(() => expect(stage.orbitCamera).toBeDefined());
  const room = screen.getByTestId('room-scene');
  const parked = new Vector3(2, 4, 8);
  stage.orbitCamera!.position.copy(parked);
  registerFrame(0.016);
  expect(camera.position.equals(parked)).toBe(true);

  screen.rerender(view('orbit', true));
  expect(stage.enabled).toBe(false);
  screen.rerender(view('walk'));
  expect(stage.enabled).toBe(false);
  registerFrame(0.016);
  expect(walker).toHaveBeenCalledTimes(1);
  expect(camera.position.equals(walkPose.position)).toBe(true);
  expect(stage.orbitCamera!.position.equals(parked)).toBe(true);

  screen.rerender(view('orbit'));
  expect(stage.enabled).toBe(true);
  registerFrame(0.16);
  expect(camera.position.toArray()).toEqual([4, 3, 2.5]);
  registerFrame(0.16);
  expect(camera.position.equals(parked)).toBe(true);
  expect(screen.getByTestId('room-scene')).toBe(room);
  expect(walker).toHaveBeenCalledTimes(1);
});
