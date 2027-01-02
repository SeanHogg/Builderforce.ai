import { recordedFailure } from '@/lib/reportError';

/**
 * Asks for a World's files as soon as its route's own module runs, not once React gets to the surface: those files are the last
 * and largest the route needs. Call it at module level, only in a module that no route without a World loads. `load` is the loader
 * the surface is made with (`canvasLazyPanels.ts`), so the surface finds its files on their way, and says itself when they cannot
 * be had. Nothing on the server. The answer comes when they are here or given up.
 */
export async function startEarly(what: string, load: (() => Promise<unknown>) | undefined): Promise<void> {
  if (typeof window === 'undefined' || !load) return;
  await load().catch(recordedFailure(what, undefined));
}
