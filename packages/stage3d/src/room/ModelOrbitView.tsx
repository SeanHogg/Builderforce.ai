/*
 * No `'use client'` — mounted only inside surfaces reached through a
 * `dynamic(..., { ssr: false })` or lazy import, since WebGL has no server-side render.
 */
import { useMemo, type ReactNode } from 'react';
import { StageViewport } from '../StageViewport';

/**
 * ONE MODEL TO LOOK AT: turn it with the pointer, seen from a distance that fits all of it. The Room designer shows a chosen file in it
 * and the canvas a 3D model's own file. `children`: the model, standing on y = 0. `size`: its width × height × depth.
 */
export function ModelOrbitView({ size: [width, height, depth], children }: { size: readonly [number, number, number]; children: ReactNode }) {
  const reach = Math.max(Math.hypot(width, height, depth), 0.01);
  const view = useMemo(() => ({ mode: 'orbit' as const, orbit: { target: [0, height / 2, 0] as [number, number, number], minDistance: reach * 0.4, maxDistance: reach * 4 } }), [height, reach]);
  const camera = useMemo(() => ({
    fov: 40, near: reach / 100, far: reach * 20, position: [reach * 0.9, height / 2 + reach * 0.6, reach * 1.1] as [number, number, number],
  }), [height, reach]);
  // Keyed by its size: a camera is only read when the canvas is made.
  return (
    <StageViewport key={reach} view={view} camera={camera} style={{ touchAction: 'none' }}>
      <hemisphereLight intensity={1.6} />
      <directionalLight position={[reach, reach * 2, reach]} intensity={1.8} />
      {children}
    </StageViewport>
  );
}
