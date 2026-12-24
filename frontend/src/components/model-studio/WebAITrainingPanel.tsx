// No `'use client'`: reached only through `next/dynamic` from client components.
/** The Studio's training panel in the web workspace's Train tab and the canvas overlay. */
import { AITrainingPanel, type AITrainingPanelProps } from '@builderforce/model-studio';
import { WebStudioHostProvider } from './WebStudioHost';

export function WebAITrainingPanel(props: AITrainingPanelProps) {
  return (
    <WebStudioHostProvider>
      <AITrainingPanel {...props} />
    </WebStudioHostProvider>
  );
}
