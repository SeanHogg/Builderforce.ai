/**
 * What a recorded call WAS: its signature (what makes two calls "the same call"), its target (what it was aimed at) and whether the run's
 * read cache answered it. Split from `runProgress.ts`, which measures a run with these.
 */

import { callFingerprint } from '@builderforce/agent-tools/run-guards';
import { stripLeadingDotSlash, toPosixPath } from '@builderforce/code/walk';
import { visitTarget } from './runActivity';
import { isMutationTool } from './runEffect';
import type { BrainTraceEvent } from './brainTriage';

/**
 * The structural signature of a call — what makes two calls "the same call". Same
 * fingerprint the live loop-breakers use (`@builderforce/agent-tools/run-guards`):
 * same tool, same arguments in any key order — so the report and the in-run
 * advisories always agree on what "identical" means.
 */
export function callSignature(ev: BrainTraceEvent): string {
  return callFingerprint(ev.label, ev.args);
}

/**
 * The signature of what a call was AIMED AT, ignoring the options around it.
 * This is the one that catches the real loop: `read_file` at offset 140, then 141,
 * then 208, then 340 is four DIFFERENT calls (so exact-duplicate detection stays
 * silent) aimed at one file. Reuses the same target extraction the live activity
 * indicator uses, so the report and the progress line always agree on what a step
 * was working on.
 */
export function targetSignature(ev: BrainTraceEvent): string | null {
  const target = subjectOf(ev);
  if (target) return `${ev.label}:${target}`;
  // A DATA/LIST read names no file, but it is still aimed at something: the tool, its
  // filters and the page. Chat #273 paged `builtin_tasks_list` fifteen times and the
  // report said "no targeted calls"; with the whole argument set as the target, every
  // distinct page is new ground and a page fetched again is a revisit.
  return isPagedDataCall(ev) ? `${ev.label}:${callFingerprint('', ev.args)}` : null;
}

/**
 * What a call was aimed at, for matching a later call against it: its target when it
 * has one, else its exact signature (tool + arguments). The recovery check in
 * `brainVerdict.ts` reads this, so "the same call succeeded later" means the same
 * command / the same file — never merely the same tool.
 */
export function callTargetKey(ev: BrainTraceEvent): string {
  return targetSignature(ev) ?? callSignature(ev);
}

const PAGE_KEYS = ['offset', 'page', 'cursor', 'skip', 'after', 'pageToken', 'page_token', 'next'] as const;

/**
 * A non-mutating call carrying a page cursor. Only PAGED calls become targets: an
 * unpaged list call repeated is usually legitimate polling ("is the run done yet?"),
 * and counting it would turn a watch loop into a no-progress verdict.
 */
function isPagedDataCall(ev: BrainTraceEvent): boolean {
  if (isMutationTool(ev.label)) return false;
  const args = ev.args && typeof ev.args === 'object' ? (ev.args as Record<string, unknown>) : null;
  return !!args && PAGE_KEYS.some((k) => args[k] != null);
}

/** What a call was aimed at, one spelling per file: `./src/a.ts`, `src\a.ts` and
 *  `src/a.ts` are the same target, so an edit of one resets reads of the others. */
export function subjectOf(ev: BrainTraceEvent): string | undefined {
  const target = visitTarget(ev.args);
  return target ? oneSpelling(target) : undefined;
}

export function oneSpelling(path: string): string {
  return stripLeadingDotSlash(toPosixPath(path));
}

/**
 * A call the run's READ CACHE answered instead of the host: an exact-repeat stub, a
 * covered window, a replay, a derived search, a repeated write not re-applied (see
 * `runStore/callPreflight.ts`). The model asked again; nothing ran. Counted on its own so
 * "EXACT duplicate" never reads as work the tools repeated, and never as a mutation.
 */
export function isCacheAnswered(ev: BrainTraceEvent): boolean {
  const r = ev.result;
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  // `skipped` alone is also a steer's skipped remainder (`steerInterrupt.ts`) — the
  // repeated-write guard's answer is the one that carries its `note`.
  return o.covered === true || o.replayed === true || o.derived === true
    || (o.skipped === true && typeof o.note === 'string')
    || (typeof o.note === 'string' && /^Duplicate \S+ call/.test(o.note));
}
