import { describe, expect, it } from 'vitest';
import { DEPLOY_TARGETS, evaluateDeployTargets, type DeployAvailability, type DeployFacts } from './deployTargets';

const github = { id: 'r1', provider: 'github' };
const gitlab = { id: 'r2', provider: 'gitlab' };

const cases: Array<{ name: string; facts: DeployFacts; expected: DeployAvailability[] }> = [
  {
    name: 'storage + github repo: everything available',
    facts: { hasStorage: true, repo: github },
    expected: [
      { id: 'static-r2', available: true },
      { id: 'github-actions', available: true },
      { id: 'cloudflare-workers', available: true },
    ],
  },
  {
    name: 'no storage: static-r2 declines storageNotConfigured',
    facts: { hasStorage: false, repo: github },
    expected: [
      { id: 'static-r2', available: false, reason: 'storageNotConfigured' },
      { id: 'github-actions', available: true },
      { id: 'cloudflare-workers', available: true },
    ],
  },
  {
    name: 'no repo bound: actions targets decline noRepoBound',
    facts: { hasStorage: true, repo: null },
    expected: [
      { id: 'static-r2', available: true },
      { id: 'github-actions', available: false, reason: 'noRepoBound' },
      { id: 'cloudflare-workers', available: false, reason: 'noRepoBound' },
    ],
  },
  {
    name: 'non-github repo: actions targets decline repoNotGithub',
    facts: { hasStorage: false, repo: gitlab },
    expected: [
      { id: 'static-r2', available: false, reason: 'storageNotConfigured' },
      { id: 'github-actions', available: false, reason: 'repoNotGithub' },
      { id: 'cloudflare-workers', available: false, reason: 'repoNotGithub' },
    ],
  },
];

describe('evaluateDeployTargets', () => {
  it.each(cases)('$name', ({ facts, expected }) => {
    expect(evaluateDeployTargets(facts)).toEqual(expected);
  });

  it('reports one result per registered target, in registry order', () => {
    const ids = evaluateDeployTargets({ hasStorage: true, repo: null }).map((r) => r.id);
    expect(ids).toEqual(DEPLOY_TARGETS.map((t) => t.id));
  });
});
