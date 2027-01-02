import type { ComponentType } from 'react';
import dynamic from 'next/dynamic';
import { requiredSurface } from '@/components/recoverableSurface';
import type { CanvasWorldSurfaceProps } from './CanvasWorldSurface';

// Real WebGL (three.js + react-three-fiber + Rapier's WASM physics) — the
// heaviest dependency this canvas pulls in, and the first one. No server-side render,
// and it must not sit in the main chunk for people who never open a `world`.
export const CanvasWorldView = requiredSurface(() => dynamic(
  () => import('./CanvasWorldView').then((module) => module.CanvasWorldView),
  { ssr: false },
));

// Keep the designer and its stage3d drag preview out of the initial board load.
export const WorldRoomDesignTab = requiredSurface(() => dynamic(
  () => import('./room/WorldRoomDesignTab').then((module) => module.WorldRoomDesignTab),
  { ssr: false },
));

// The `scene3d` surface — a `scene` object's generation panel. Dynamic for the same
// reason: it lazily reaches for the studio engine (WebGPU diffusion) only once a
// `scene` object is actually opened, never in the main chunk otherwise.
export const CanvasSceneGeneratorPanel = requiredSurface(() => dynamic(
  () => import('./CanvasSceneGeneratorPanel').then((module) => module.CanvasSceneGeneratorPanel),
  { ssr: false },
));

// The `timeline` surface — a video object's editor at full size. Split so a board that
// never opens a video does not carry the timeline editor in its main chunk.
export const CanvasTimelineSurface = requiredSurface(() => dynamic(
  () => import('./CanvasTimelineSurface').then((module) => module.CanvasTimelineSurface),
  { ssr: false },
));

// The `model3d` surface — a hand-built 3D model at full size. Real WebGL, so it is split
// for the same reason the world is: a board that never opens a model must not pay for three.js.
export const CanvasModel3dSurface = requiredSurface(() => dynamic(
  () => import('./CanvasModel3dSurface').then((module) => module.CanvasModel3dSurface),
  { ssr: false },
));

/** The loader `CanvasWorldSurface` is made with. Not set where the compiler takes the loader out: on the server. */
let worldLoader: (() => Promise<ComponentType<CanvasWorldSurfaceProps>>) | undefined;

// The web host of the one Agent World shell. The graph stays lazy inside it. Its `import()` is written inside `dynamic()` and
// nowhere else: the compiler leaves a World out of the server's bundle only there (`scripts/lib/serverGraph.mjs`).
export const CanvasWorldSurface = requiredSurface(() => dynamic(
  worldLoader = () => import('./CanvasWorldSurface').then((module) => module.CanvasWorldSurface),
  { ssr: false },
));

/** Loads a session's World ahead (`useSessionWorldReady`), with the loader above, so the very files the session opens with. */
export const loadCanvasWorldSurface = async (): Promise<unknown> => worldLoader?.();

// The same board's World, handed to a host that draws it itself.
export const HostedWorldSurface = requiredSurface(() => dynamic(
  () => import('./hostWorld/HostedWorldSurface').then((module) => module.HostedWorldSurface),
  { ssr: false },
));

export const VoiceConfigPanel = requiredSurface(() => dynamic(
  () => import('@/components/builder/VoiceConfigPanel').then((module) => module.VoiceConfigPanel),
  { ssr: false },
));

export const AITrainingPanel = requiredSurface(() => dynamic(
  () => import('@/components/model-studio/WebAITrainingPanel').then((module) => module.WebAITrainingPanel),
  { ssr: false },
));

export const CanvasGamePanel = requiredSurface(() => dynamic(
  () => import('./CanvasGamePanel').then((module) => module.CanvasGamePanel),
  { ssr: false },
));

// The Environments console: every live run of this workspace, its services, topology and logs.
export const EnvironmentsPanel = requiredSurface(() => dynamic(
  () => import('@/components/environments/EnvironmentsPanel').then((module) => module.EnvironmentsPanel),
  { ssr: false },
));

export const CanvasPublishPanel = requiredSurface(() => dynamic(
  () => import('./CanvasPublishPanel').then((module) => module.CanvasPublishPanel),
  { ssr: false },
));

export const CanvasReleasesPanel = requiredSurface(() => dynamic(
  () => import('./CanvasReleasesPanel').then((module) => module.CanvasReleasesPanel),
  { ssr: false },
));
