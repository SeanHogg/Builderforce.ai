import { describe, expect, it } from 'vitest';
import {
  PLATFORM_TOOLS_DIRECTIVE,
  fileCountLabel,
  followUpDirectiveBody,
  incidentDirectiveBody,
  priorChangesBlockBody,
  remediationDirectiveBody,
  reviewDirectiveBody,
  workspaceBlockBody,
  workspaceSourceRef,
} from './cloudPrepareDirectives';
import { workModeToolingPrompt } from './costLoop/workModePrompt';

const bound = {
  repo: { owner: 'acme', repo: 'web', base: 'main' },
  topLevel: ['src', 'README.md'],
  fileCount: 12,
  truncated: false,
  priorChanges: [],
} as never;

describe('cloudPrepareDirectives', () => {
  it('names the repository, its base and the top-level entries when one is bound', () => {
    const body = workspaceBlockBody(bound, 'acme/web');
    expect(body).toContain('**acme/web** (base `main`)');
    expect(body).toContain('contains 12 file(s)');
    expect(body).toContain('- `src`');
  });

  it('says plainly that no repository is bound, with the reason', () => {
    const body = workspaceBlockBody({ repo: null, topLevel: [], fileCount: 0, truncated: false, priorChanges: [], reason: 'no git' } as never, null);
    expect(body).toContain('No repository is bound to this task (no git)');
  });

  it('regression: tells the model to WRITE the IDE workspace, not dump prose', () => {
    const view = {
      repo: null, ide: { projectId: 34, projectName: 'Brain App' }, topLevel: ['src/', 'package.json'], fileCount: 4, truncated: false, priorChanges: [],
    } as never;
    const block = workspaceBlockBody(view, null);
    expect(block).toContain('IDE workspace');
    expect(block).toContain('Brain App');
    expect(block).toContain('write_file');
    expect(block).toContain('- `src/`');
    expect(block).not.toMatch(/no files to edit/i);
    expect(block).not.toMatch(/return the complete deliverable in your final summary/i);
    expect(workspaceSourceRef(view)).toBe('workspace:Brain App');
  });

  it('falls back to prose only when neither git nor workspace is bound', () => {
    const view = { repo: null, reason: 'no repo bound to this task', topLevel: [], fileCount: 0, truncated: false, priorChanges: [] } as never;
    expect(workspaceBlockBody(view, null)).toMatch(/no files to edit/i);
    expect(workspaceSourceRef(view)).toBe('unbound workspace');
    expect(workspaceSourceRef(bound)).toBe('acme/web');
    expect(workModeToolingPrompt({ diffEdits: false, parallelReads: false })).toMatch(/no repository and no IDE workspace/i);
  });

  it('marks a truncated listing with a plus', () => {
    expect(fileCountLabel({ fileCount: 500, truncated: true } as never)).toBe('500+');
    expect(fileCountLabel({ fileCount: 5, truncated: false } as never)).toBe('5');
  });

  it('lists prior-pass files, and is null on a clean branch', () => {
    expect(priorChangesBlockBody([])).toBeNull();
    expect(priorChangesBlockBody([{ path: 'a.ts', status: 'modified' }] as never)).toContain('- `a.ts` (modified)');
  });

  it('states the remediation attempt and phase', () => {
    const pre = remediationDirectiveBody({ attempt: 1, maxAttempts: 2, buildError: 'boom', runUrl: 'https://ci/1', phase: 'pre_merge' });
    expect(pre).toContain('attempt 1/2');
    expect(pre).toContain('FAILED — it must be green before the PR can merge');
    expect(pre).toContain('CI run: https://ci/1');
    expect(remediationDirectiveBody({ attempt: 2, maxAttempts: 2, buildError: 'boom', runUrl: null, phase: 'post_merge' })).toContain('was merged but the build then FAILED');
  });

  it('carries the follow-up directive and the prior execution when known', () => {
    expect(followUpDirectiveBody({ directive: 'do X', priorExecutionId: 7 })).toContain('(execution #7)');
    expect(followUpDirectiveBody({ directive: 'do X', priorExecutionId: null })).not.toContain('execution #');
  });

  it('names the incident when one is given', () => {
    expect(incidentDirectiveBody('inc-1')).toContain('incident `inc-1`');
    expect(incidentDirectiveBody(null)).not.toContain('incident `');
    expect(reviewDirectiveBody()).toContain('builtin_reviews_record');
    expect(PLATFORM_TOOLS_DIRECTIVE).toContain('builtin_tasks_create');
  });
});
