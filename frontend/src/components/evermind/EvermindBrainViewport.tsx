import { useState } from 'react';
import { StageViewport } from '@builderforce/stage3d/stage';
import { canRenderWebgl } from '@/lib/canRenderWebgl';
import { EvermindBrainScene, type EvermindBrainSceneProps } from './EvermindBrainScene';

interface EvermindBrainViewportProps extends EvermindBrainSceneProps {
  label: string;
}

const brainCamera = { position: [1.2, 0.65, 3] as [number, number, number], zoom: 200, near: 0.1, far: 20 };

/** Studio's lighting and framing for the shared brain scene. */
export function EvermindBrainViewport({ label, ...scene }: EvermindBrainViewportProps) {
  const [available] = useState(canRenderWebgl);
  // The surrounding panel keeps the keyboard-operable region legend and learnings.
  if (!available) return null;
  return (
    <div role="group" aria-label={label} style={{ position: 'relative', flex: '1 1 300px', minHeight: 260 }}>
      <StageViewport orthographic view={{ mode: 'fixed' }}
        camera={brainCamera}
        style={{ position: 'absolute', inset: 0 }}>
        <ambientLight intensity={1.35} />
        <directionalLight position={[2, 3, 4]} intensity={2} />
        <EvermindBrainScene {...scene} />
      </StageViewport>
    </div>
  );
}
