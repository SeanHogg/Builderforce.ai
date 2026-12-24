// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.
/**
 * The web workspace's Model Studio host: the web client over `apiClient`, an anchor download,
 * and the training worker the package constructs by URL (`worker-factory`, stubbed for server
 * builds in `next.config.js`). Every web mount of a Studio panel sits under this provider.
 */
import type { ReactNode } from 'react';
import { ModelStudioHostProvider } from '@builderforce/model-studio';
import { createTrainingWorker } from '@builderforce/model-studio/worker-factory';
import { downloadBlob } from '@/lib/download';
import { openSaveFolder } from '@/lib/saveFolder';
import { openSaveTarget } from '@/lib/saveTarget';
import { webModelStudioClient } from '@/lib/modelStudio/webModelStudioClient';
import { useStudioHostKit, type StudioHostBase } from './useStudioHostKit';

const WEB_HOST_BASE: StudioHostBase = {
  client: webModelStudioClient,
  saveBlob: downloadBlob,
  // A large artifact streams into a file picked from the click (none where the browser has no picker);
  // several large files go into ONE folder picked from the click.
  openSaveTarget,
  openSaveFolder,
  trainingWorker: createTrainingWorker,
};

export function WebStudioHostProvider({ children }: { children: ReactNode }) {
  const host = useStudioHostKit(WEB_HOST_BASE);
  return <ModelStudioHostProvider host={host}>{children}</ModelStudioHostProvider>;
}
