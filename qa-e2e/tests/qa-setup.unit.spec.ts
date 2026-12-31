/** The suite's own setup rules: what CI says about the signed-in workspace, and which .vsix the offline spec installs. No browser, no sign-in. */
import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packageVsix } from '../src/vsix-offline/launch';
import { announcesSignIn, canPushCanvasSync, describeWorkspaceRole } from '../src/workspaceRole';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');

test('regression: the sign-in is logged by the process that starts the run, not by each worker', () => {
  expect(announcesSignIn({ GITHUB_ACTIONS: 'true' })).toBe(true);
  expect(announcesSignIn({ GITHUB_ACTIONS: 'true', TEST_WORKER_INDEX: '0' })).toBe(false);
  expect(announcesSignIn({})).toBe(false);
});

test('canvas sync pushes need Contributor or higher', () => {
  for (const role of ['contributor', 'developer', 'manager', 'owner']) expect(canPushCanvasSync(role), role).toBe(true);
  for (const role of ['viewer', 'member', '', undefined, null]) expect(canPushCanvasSync(role), String(role)).toBe(false);
});

test('regression: a viewer workspace is named in a warning with the usable workspaces, by id and role only', () => {
  const all = [
    { id: 11, role: 'viewer', name: 'Secret name', slug: 'secret-slug' },
    { id: 12, role: 'viewer', name: 'Other name' },
    { id: 13, role: 'owner', name: 'Third name' },
    { id: 14, role: 'developer', name: 'Fourth name' },
    { id: 15, role: 'contributor', name: 'Fifth name' },
  ];
  const { info, warning } = describeWorkspaceRole(all[0], all);
  expect(info).toBe('Using workspace #11 (viewer)');
  expect(warning).toContain('BF_QA_TENANT_ID');
  expect(warning).toContain('#13 (owner), #14 (developer), #15 (contributor)');
  expect(warning).not.toContain('#12');
  expect(`${info}${warning}`).not.toMatch(/name|slug/i);

  expect(describeWorkspaceRole(all[3], all)).toEqual({ info: 'Using workspace #14 (developer)' });
  expect(describeWorkspaceRole(all[4], all)).toEqual({ info: 'Using workspace #15 (contributor)' });
  expect(describeWorkspaceRole(all[0], all.slice(0, 2)).warning).toContain('no workspace with that access');
});

test('regression: the offline spec installs the package CI built before the suite, and never builds during it', () => {
  const directory = mkdtempSync(join(tmpdir(), 'bf-qa-setup-'));
  const before = process.env.BF_A6_VSIX;
  try {
    const file = join(directory, 'builderforce.vsix');
    process.env.BF_A6_VSIX = file;
    expect(() => packageVsix()).toThrow(/Packaging the extension failed/);
    writeFileSync(file, 'package');
    expect(packageVsix().path).toBe(file);
  } finally {
    if (before === undefined) delete process.env.BF_A6_VSIX;
    else process.env.BF_A6_VSIX = before;
    rmSync(directory, { recursive: true, force: true });
  }
});
