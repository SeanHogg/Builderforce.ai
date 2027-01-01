'use client';

import dynamic from 'next/dynamic';
import { requiredSurface } from '@/components/recoverableSurface';

/**
 * A page's drawing, loaded only when the page holds one, so the drawing model stays out of every first paint.
 * Its own client module because `DocumentMarkdown` also renders on the server.
 */
export const LazyMarkdownDrawing = requiredSurface(() => dynamic(() => import('./MarkdownDrawing').then((m) => m.ReadOnlyDrawing), {
  // Gives the chunk its own Suspense boundary, so waiting for it never blanks the page around the drawing.
  loading: () => null,
}));
