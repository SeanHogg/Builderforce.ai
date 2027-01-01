import dynamic from 'next/dynamic';
import { requiredSurface } from '@/components/recoverableSurface';

/**
 * WebGL has no server-side render, and a board full of web games (or a room full of
 * places) must not pay for Three.js, the walker and the physics engine to look at one.
 * The level's runtime is its own chunk, loaded when a place is actually played — never
 * before. ONE loader, so every surface that plays a level asks for the same chunk.
 */
export const loadWorldViewport = () => import('./WorldViewport').then((module) => module.WorldViewport);

/** The play surface's handle: no loading UI of its own. A surface that wants one wraps `loadWorldViewport`. */
export const LazyWorldViewport = requiredSurface(() => dynamic(loadWorldViewport, { ssr: false }));
