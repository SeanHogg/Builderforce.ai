import { render } from '@testing-library/react';
import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import StageOrbitControls from './StageOrbitControls';

type Frame = (state: unknown, delta: number) => void;
const { state, frames } = vi.hoisted(() => ({
  state: { size: { width: 400, height: 300 }, gl: { domElement: document.createElement('canvas') }, invalidate: vi.fn() },
  frames: new Set<Frame>(),
}));
vi.mock('@react-three/fiber', async () => {
  const { useLayoutEffect } = await import('react');
  return {
    useThree: <T,>(select: (value: typeof state) => T) => select(state),
    useFrame: (frame: Frame) => useLayoutEffect(() => {
      frames.add(frame);
      return () => { frames.delete(frame); };
    }, [frame]),
  };
});

it('regression: room orbit uses the shared gestures, damps on demand, parks during walks and applies updated limits', () => {
  const camera = new PerspectiveCamera(55);
  camera.position.set(0, 0, 6);
  const canvas = state.gl.domElement;
  const frame = () => frames.forEach((tick) => tick(state, 1 / 60));
  const settle = () => { for (let i = 0; i < 220; i++) frame(); };
  const controls = (enabled: boolean, origin = 0, maxDistance = 10, maxPolarAngle = Math.PI) => (
    <StageOrbitControls camera={camera} target={[origin, 0, 0]} enabled={enabled}
      minDistance={2} maxDistance={maxDistance} minPolarAngle={0} maxPolarAngle={maxPolarAngle} />
  );
  const view = render(controls(true));
  expect(camera.position.toArray()).toEqual([0, 0, 6]);
  const wheel = (deltaY: number) => canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }));
  wheel(-5000);
  frame();
  expect(camera.position.z).toBeGreaterThan(2);
  expect(camera.position.z).toBeLessThan(6);
  settle();
  expect(camera.position.z).toBeCloseTo(2);
  state.invalidate.mockClear();
  frame();
  expect(state.invalidate).not.toHaveBeenCalled();

  const pointer = (type: string, x: number) => canvas.dispatchEvent(new PointerEvent(type, {
    pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 0, button: 0,
  }));
  pointer('pointerdown', 0);
  pointer('pointermove', 80);
  pointer('pointerup', 80);
  frame();
  const interrupted = camera.position.clone();
  const orientation = camera.quaternion.clone();
  view.rerender(controls(false));
  settle();
  expect(camera.position.toArray()).toEqual(interrupted.toArray());
  expect(camera.quaternion.toArray()).toEqual(orientation.toArray());
  view.rerender(controls(true));
  settle();
  expect(camera.position.toArray()).toEqual(interrupted.toArray());
  // A dolly after resuming follows the interrupted heading, even once damping has settled.
  wheel(200);
  settle();
  expect(camera.position.clone().normalize().distanceTo(interrupted.clone().normalize())).toBeLessThan(1e-6);
  wheel(-5000);
  settle();
  expect(camera.position.x).toBeLessThan(0);
  expect(camera.position.length()).toBeCloseTo(2);

  for (let cycle = 0; cycle < 2; cycle++) {
    const parked = camera.position.clone();
    view.rerender(controls(false));
    wheel(1000);
    settle();
    expect(camera.position.distanceTo(parked)).toBeCloseTo(0);
    view.rerender(controls(true));
    expect(camera.position.distanceTo(parked)).toBeCloseTo(0);
  }
  view.rerender(controls(true, 3, 4));
  wheel(5000);
  settle();
  expect(camera.position.distanceTo(new Vector3(3, 0, 0))).toBeCloseTo(4);
  // Resize a room after panning. Tighter distance and polar limits constrain
  // the live orbit around its current focus, including while input is parked.
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: 65, deltaY: -30 }));
  settle();
  const pannedFocus = camera.getWorldDirection(new Vector3()).multiplyScalar(4).add(camera.position);
  expect(pannedFocus.distanceTo(new Vector3(3, 0, 0))).toBeGreaterThan(0.1);
  view.rerender(controls(false, 3, 4));
  view.rerender(controls(false, 3, 3, Math.PI / 3));
  settle();
  expect(camera.position.distanceTo(pannedFocus)).toBeCloseTo(3);
  expect(camera.position.y - pannedFocus.y).toBeCloseTo(1.5);
  view.rerender(controls(true, 3, 3, Math.PI / 3));
  const retained = camera.getWorldDirection(new Vector3()).multiplyScalar(3).add(camera.position);
  expect(retained.distanceTo(pannedFocus)).toBeCloseTo(0);
  view.unmount();
  state.invalidate.mockClear();
  wheel(-2000);
  expect(state.invalidate).not.toHaveBeenCalled();
});
