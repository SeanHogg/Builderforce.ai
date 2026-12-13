/** The capability shapes behind `code_dossier` and `visualizer_show` (they live with their owners, as `research-capability.ts`). */

import type { ViewSpec } from '../viewSpec.js';
import type { CodeDossier, DossierFacet } from './model.js';

export interface DossierArgs { scope?: string; facets?: readonly DossierFacet[]; rootId?: string }
export interface DossierCapability { dossier(args: DossierArgs): Promise<CodeDossier> }

/** `pending`: refs the view accepted on a truncated graph but could not confirm are lit (not in `drawn`); absent when none. */
export interface ViewDrawn { drawn: number; missing: string[]; pending?: string[] }
export interface VisualizerViewCapability { show(spec: ViewSpec): Promise<ViewDrawn> }
