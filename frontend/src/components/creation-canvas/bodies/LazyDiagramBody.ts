import dynamic from 'next/dynamic';
import { requiredSurface } from '@/components/recoverableSurface';

/**
 * The diagram body, loaded on first draw rather than with the board: most boards never hold a diagram, and its SVG renderer is
 * code no other card needs. Read by the card (`CREATION_BODIES`) and by the export that draws one off screen.
 */
export const DiagramBody = requiredSurface(() => dynamic(() => import('./DiagramBody').then((module) => module.DiagramBody), { ssr: false }));
