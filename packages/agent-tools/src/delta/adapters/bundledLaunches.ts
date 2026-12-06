/**
 * delta/adapters/bundledLaunches.ts — each pinned analyzer's {@link BundledToolLaunch} by name, for callers that run the
 * three tools generically (`analyze_codebase`). The launch itself lives in the tool's own adapter, once.
 */

import type { AnalyzerName } from '../../analyzerSpecs.js';
import type { BundledToolLaunch } from './bundledTool.js';
import { dependencyCruiserLaunch } from './dependencyCruiser.js';
import { jscpdLaunch } from './jscpd.js';
import { knipLaunch } from './knip.js';

export const BUNDLED_LAUNCHES: Readonly<Record<AnalyzerName, BundledToolLaunch>> = {
  'dependency-cruiser': dependencyCruiserLaunch,
  jscpd: jscpdLaunch,
  knip: knipLaunch,
};
