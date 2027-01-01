import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { routeTeaserMetadata } from '@/lib/routeTeaserMetadata';
import CanvasWorldClient from './CanvasWorldClient';

/**
 * SERVER route entry for `/create`, the whole World. Its client island is beside it;
 * this module exists so the route can declare a head, which a `'use client'`
 * module cannot. A page, not a layout: every board under `/create/*` would
 * otherwise inherit this canonical. See `routeTeaserMetadata`.
 */
export async function generateMetadata() {
  return routeTeaserMetadata(CANVAS_ROUTE);
}

export default function CanvasWorldPage() {
  return <CanvasWorldClient />;
}
