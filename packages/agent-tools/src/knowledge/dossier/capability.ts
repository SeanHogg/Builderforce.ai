/** The capability shapes behind `code_dossier` and `visualizer_show` (they live with their owners, as `research-capability.ts`). */

import type { ViewSpec } from '../viewSpec.js';
import type { CodeDossier, DossierFacet } from './model.js';

export interface DossierArgs { scope?: string; facets?: readonly DossierFacet[]; rootId?: string }
export interface DossierCapability { dossier(args: DossierArgs): Promise<CodeDossier> }

export interface ViewDrawn { drawn: number; missing: string[] }
export interface VisualizerViewCapability { show(spec: ViewSpec): Promise<ViewDrawn> }
