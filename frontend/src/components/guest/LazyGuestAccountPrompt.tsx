import dynamic from 'next/dynamic';
import { optionalSurface } from '../recoverableSurface';

/**
 * `GuestAccountPrompt` off the first paint, for the two places in the root closure that mount it: the shell's catch-all
 * copy and a section whose read was refused. Only a guest with a refused read ever sees it, so it must not cost every
 * visitor its parse. `ssr: false` because the wall it reads is written by the browser's transport.
 */
export const LazyGuestAccountPrompt = optionalSurface(() => dynamic(
  () => import('./GuestAccountPrompt').then((module) => module.GuestAccountPrompt),
  { ssr: false },
));
