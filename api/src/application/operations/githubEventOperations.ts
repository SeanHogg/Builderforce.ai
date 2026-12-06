/**
 * Which operations a GitHub webhook event runs (docs/specs/zero-cost-platform.md §3.1: the seven
 * repo and pull-request operations are `event`, run by the GitHub webhook). ONE table, so the
 * route holds no per-event `if` and a new operation is a row here.
 *
 * Each operation throttles itself (`minIntervalMs` on its registry entry), so a burst of events
 * runs the sweep once per window, not once per event.
 */

/** Events that only change repo state (a push, a CI result): the delivery probe and the activity feed. */
const BY_EVENT: Readonly<Record<string, readonly string[]>> = {
  push: ['repo-activity', 'repo-delivery'],
  pull_request: ['repo-activity', 'pr-ticket-reconciler', 'repo-delivery', 'orphaned-draft-prs'],
  pull_request_review: ['repo-activity', 'pr-conduct', 'pr-merge'],
  workflow_run: ['repo-delivery', 'gh-actions-reconcile', 'pr-merge'],
  check_suite: ['repo-delivery', 'pr-merge'],
  check_run: ['repo-delivery', 'pr-merge'],
  status: ['repo-delivery', 'pr-merge'],
  deployment_status: ['repo-delivery'],
};

/** A PR entering or leaving the merge queue is also work for the merge and conduct passes. */
const MERGE_QUEUE_EXTRA: readonly string[] = ['pr-merge', 'pr-conduct'];

export interface GithubEventFacts {
  /** The event is a pull request action that enters or leaves the merge queue (`pullRequestActionSignalsSweep`). */
  mergeQueueAction?: boolean;
}

/** The operation keys one webhook event runs, in order, without repeats. Empty for an event no operation reads. */
export function githubEventOperations(event: string | null | undefined, facts: GithubEventFacts = {}): string[] {
  const keys = [...(event ? BY_EVENT[event] ?? [] : [])];
  if (facts.mergeQueueAction) for (const key of MERGE_QUEUE_EXTRA) if (!keys.includes(key)) keys.push(key);
  return keys;
}
