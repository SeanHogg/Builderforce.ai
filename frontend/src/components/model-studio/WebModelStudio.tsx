// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.
/** The Model Studio mounted in the web workspace (the `finetune` modality's center). */
import type { ComponentProps } from 'react';
import { ModelStudio } from '@builderforce/model-studio';
import { WebStudioHostProvider } from './WebStudioHost';

export type WebModelStudioProps = ComponentProps<typeof ModelStudio>;

export function WebModelStudio(props: WebModelStudioProps) {
  return (
    <WebStudioHostProvider>
      <ModelStudio {...props} />
    </WebStudioHostProvider>
  );
}
