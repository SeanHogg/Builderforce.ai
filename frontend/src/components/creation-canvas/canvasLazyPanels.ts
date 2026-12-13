import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';
import type { Canvas3DViewProps } from '@/components/canvas/Canvas3DView';
import type { CreationFlowNode } from './CreationNode';
import type { CanvasRoomSurfaceProps } from './CanvasRoomSurface';

export const Canvas3DView = dynamic(
  () => import('@/components/canvas/Canvas3DView')
    .then((module) => module.Canvas3DView as ComponentType<Canvas3DViewProps<CreationFlowNode>>),
  { ssr: false },
);

// Real WebGL (three.js + react-three-fiber + Rapier's WASM physics) — the
// heaviest dependency this canvas pulls in, and the first one. Dynamic +
// `ssr: false` for the same reason Canvas3DView is: no server-side render,
// and it must not sit in the main chunk for people who never open a `world`.
export const CanvasWorldView = dynamic(
  () => import('./CanvasWorldView').then((module) => module.CanvasWorldView),
  { ssr: false },
);

// The room — and, placed inside it, the session: the depth projection above opens at
// full size from the diorama on the table. Same WebGL stack as the world and split for
// the same reason — a person who only ever opens the board must not pay for three.js
// to have a room they have not pressed.
export const CanvasRoomSurface = dynamic(
  () => import('./CanvasRoomSurface')
    .then((module) => module.CanvasRoomSurface as ComponentType<CanvasRoomSurfaceProps<CreationFlowNode>>),
  { ssr: false },
);

// The `scene3d` surface — a `scene` object's generation panel. Dynamic for the same
// reason: it lazily reaches for the studio engine (WebGPU diffusion) only once a
// `scene` object is actually opened, never in the main chunk otherwise.
export const CanvasSceneGeneratorPanel = dynamic(
  () => import('./CanvasSceneGeneratorPanel').then((module) => module.CanvasSceneGeneratorPanel),
  { ssr: false },
);

// The `timeline` surface — a video object's editor at full size. Split so a board that
// never opens a video does not carry the timeline editor in its main chunk.
export const CanvasTimelineSurface = dynamic(
  () => import('./CanvasTimelineSurface').then((module) => module.CanvasTimelineSurface),
  { ssr: false },
);

// The `model3d` surface — a hand-built 3D model at full size. Real WebGL, so it is split
// for the same reason the world is: a board that never opens a model must not pay for three.js.
export const CanvasModel3dSurface = dynamic(
  () => import('./CanvasModel3dSurface').then((module) => module.CanvasModel3dSurface),
  { ssr: false },
);

// The `knowledge` surface — the ONE `KnowledgeGraphView`, an instanced three.js scene.
// Real WebGL, so it is split for the same reason as the world and the model: a board
// that never opens knowledge must not pay for three.js, and no edge route should carry
// it to server-render a view that draws only in the browser.
export const CanvasKnowledgeSurface = dynamic(
  () => import('./CanvasKnowledgeSurface').then((module) => module.CanvasKnowledgeSurface),
  { ssr: false },
);

// The web host of the one Agent World shell. The graph stays lazy inside it.
export const CanvasWorldSurface = dynamic(
  () => import('./CanvasWorldSurface').then((module) => module.CanvasWorldSurface),
  { ssr: false },
);

export const VoiceConfigPanel = dynamic(
  () => import('@/components/builder/VoiceConfigPanel').then((module) => module.VoiceConfigPanel),
  { ssr: false },
);

export const AITrainingPanel = dynamic(
  () => import('@/components/AITrainingPanel').then((module) => module.AITrainingPanel),
  { ssr: false },
);

export const CanvasGamePanel = dynamic(
  () => import('./CanvasGamePanel').then((module) => module.CanvasGamePanel),
  { ssr: false },
);

// The Environments console: every live run of this workspace, its services, topology and logs.
export const EnvironmentsPanel = dynamic(
  () => import('@/components/environments/EnvironmentsPanel').then((module) => module.EnvironmentsPanel),
  { ssr: false },
);

export const CanvasPublishPanel = dynamic(
  () => import('./CanvasPublishPanel').then((module) => module.CanvasPublishPanel),
  { ssr: false },
);

export const CanvasReleasesPanel = dynamic(
  () => import('./CanvasReleasesPanel').then((module) => module.CanvasReleasesPanel),
  { ssr: false },
);
