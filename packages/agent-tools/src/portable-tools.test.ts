import { expect, it } from 'vitest';
import { buildCoreToolRegistry } from './core-tools.js';

const registry = buildCoreToolRegistry();
const call = async (name: string, args: Record<string, unknown>) =>
  (await registry.dispatch(name, args, { workspaceRoot: '', caps: { capabilities: new Set() } })).data;

it('runs portable detector selection without Node workspace capabilities', async () => {
  const { rules } = await call('code_shield', {});
  expect(rules).toContain('secret.private-key');
  const subject = { path: 'config.txt', content: ['-----BEGIN', 'PRIVATE KEY-----'].join(' ') };
  expect(await call('code_shield', { ...subject, rules: ['secret.private-key'] })).toMatchObject({ ok: true, total: 1 });
  expect(await call('code_shield', { ...subject, rules: ['secret.github-token'] })).toMatchObject({ ok: true, total: 0 });
  expect(await call('code_shield', { ...subject, rules: ['unknown'] })).toMatchObject({ ok: false });
});

it('replays evidence and review without granting live approval', async () => {
  const review = { reviewerModel: 'second', diffHash: 'a', findings: [], verdict: 'approved' };
  const args = { authors: ['first'], diffHash: 'a', review };
  expect(await call('review_gate', args)).toMatchObject({ simulation: true, verdict: { ok: true } });
  expect(await call('review_gate', { ...args, diffHash: 'b' })).toMatchObject({ simulation: true, verdict: { ok: false } });
  expect(await call('evidence_gate', { files: [{ absPath: 'src/main.ts', isNew: true, deleted: false, hash: 'a' }] }))
    .toMatchObject({ simulation: true, verdict: { ok: false } });
  expect(await call('graph', { path: 'src/main.ts' })).toMatchObject({ ok: false });
});
