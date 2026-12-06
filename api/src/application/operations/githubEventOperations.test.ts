import { describe, expect, it } from 'vitest';
import { findOperation } from './operationRegistry';
import { githubEventOperations } from './githubEventOperations';

describe('githubEventOperations', () => {
  it('runs the activity feed and delivery probe for a push', () => {
    expect(githubEventOperations('push')).toEqual(['repo-activity', 'repo-delivery']);
  });

  it('adds merge and conduct only for a merge-queue pull request action, without repeats', () => {
    expect(githubEventOperations('pull_request')).not.toContain('pr-merge');
    const queued = githubEventOperations('pull_request', { mergeQueueAction: true });
    expect(queued).toEqual(expect.arrayContaining(['pr-merge', 'pr-conduct']));
    expect(new Set(queued).size).toBe(queued.length);
  });

  it('runs nothing for an event no operation reads', () => {
    expect(githubEventOperations('ping')).toEqual([]);
    expect(githubEventOperations(undefined)).toEqual([]);
  });

  it('names only registered event operations triggered by the GitHub webhook', () => {
    for (const event of ['push', 'pull_request', 'pull_request_review', 'workflow_run', 'check_run', 'status']) {
      for (const key of githubEventOperations(event, { mergeQueueAction: true })) {
        expect(findOperation(key)?.mode, key).toBe('event');
      }
    }
  });
});
