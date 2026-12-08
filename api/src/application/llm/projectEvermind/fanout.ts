import { reportCaughtError } from '../../observability/caughtErrorReporter';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { resolveEvermindTargets, isLiveLearnTarget } from './grouping';
import { dispatchProjectEvermindLearnText } from './coordinator';

/** One target that received a contribution in a fan-out. */
interface EvermindContribution {
  projectId: number;
  ref: string | null;
  version: number;
  name: string;
}

/**
 * Contribute `text` to EVERY live Evermind a surface bound to `projectId` targets
 * (self + IDE builds; see {@link resolveEvermindTargets}) — the ONE learn fan-out every
 * NON-chat surface uses (cloud engine, on-prem runner, any run that produces a learnable
 * exemplar). The chat learn gate ({@link import('../brain/brainEvermindLearning')}) uses
 * the same resolver + {@link isLiveLearnTarget} predicate to compute its per-target
 * outcome, so all surfaces agree on which Everminds learn. Best-effort per target; a
 * single coordinator failure never blocks the others. Returns the targets contributed to
 * (for reporting / provenance). No-op on empty/short text.
 */
export async function contributeTextToProjectEverminds(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  text: string,
  weight?: number,
  prompt?: string | null,
  /** Provenance, forwarded verbatim to every target so a fan-out to a project's IDE
   *  builds records the same source chat on each. */
  opts: { chatId?: number | null } = {},
): Promise<EvermindContribution[]> {
  if ((text ?? '').trim().length < 20) return [];
  const targets = (await resolveEvermindTargets(env, db, tenantId, projectId)).filter(isLiveLearnTarget);
  await Promise.all(
    targets.map((h) =>
      dispatchProjectEvermindLearnText(env, tenantId, h.projectId, text, weight, prompt, opts).catch((error) => { /* per-target best-effort */
        reportCaughtError(error, { source: "application/llm/projectEvermind.ts", operation: "contributeTextToProjectEverminds" });
      }),
    ),
  );
  return targets.map((h) => ({ projectId: h.projectId, ref: h.ref, version: h.version, name: h.name }));
}
