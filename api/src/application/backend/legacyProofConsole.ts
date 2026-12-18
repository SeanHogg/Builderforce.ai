/**
 * Refuse the retired public proof-console handlers (SEC-G021).
 *
 * The wizard-of-oz and pilot realization targets used to generate PUBLIC handlers
 * (`/queue`, `/pilot-report`, `verify: 'none'`) whose replies carried requester and
 * cohort contacts. New builds no longer generate them (the reads moved behind the
 * superadmin gate, UX-G008), but apps hosted before that change still serve them
 * from their stored handler specs. A stored manifest is the tenant's to edit, so
 * the platform refuses them here regardless of what the manifest says.
 *
 * ── THE MARKER ──────────────────────────────────────────────────────────────
 * A handler spec records no target id, so the only reliable fingerprint is the
 * COMBINATION the targets wrote: the route, `verify: 'none'`, and a `data` step
 * reading that target's own collection. A user handler that is merely named
 * `queue`, or that is authenticated, or that reads some other collection, does not
 * match and keeps being served.
 */

import type { HandlerSpec } from './handlerSpec';
import { PILOT_COLLECTION } from '../realization/targets/pilot';
import { WIZARD_OF_OZ_COLLECTION } from '../realization/targets/wizardOfOz';

/** route/name the retired handler used → the collection the target's handler read. */
const LEGACY_PROOF_CONSOLES: ReadonlyArray<{ name: string; collection: string }> = [
  { name: 'queue', collection: WIZARD_OF_OZ_COLLECTION },
  { name: 'pilot-report', collection: PILOT_COLLECTION },
];

const bare = (value: string): string => value.replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase();

export function isLegacyProofConsoleHandler(spec: HandlerSpec): boolean {
  if (spec.verify !== 'none') return false;
  const route = bare(spec.route);
  const name = bare(spec.name ?? '');
  return LEGACY_PROOF_CONSOLES.some(
    (legacy) =>
      (route === legacy.name || name === legacy.name) &&
      spec.steps.some((step) => step.kind === 'data' && step.collection === legacy.collection),
  );
}
