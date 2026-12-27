import assert from 'node:assert/strict';
import { describe, it, after } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const work = mkdtempSync(join(tmpdir(), 'scan-registry-'));
after(() => rmSync(work, { recursive: true, force: true }));

describe('shared guard registry and baseline', () => {
  it('preserves guard arguments, diagnoses duplicate IDs, and never ratchets a failed scan', async () => {
    const { registerGuards, guardReport, scanExit } = await import('../../packages/agent-tools/src/scan/node/index.mjs');
    const guard = ['check:example', 'example.mjs', '--target', 'src'];
    assert.deepEqual(registerGuards([guard]), [{ id: 'check:example', scope: 'repo', file: 'example.mjs', args: ['--target', 'src'] }]);
    assert.throws(() => registerGuards([guard, guard]), /Duplicate/);
    const { findings } = guardReport([{ name: 'check:example', code: 1, output: 'details' }]);
    const baseline = join(work, 'baseline.txt');
    assert.equal(scanExit({ findings, analyzerStatus: [] }, { baseline }), 1);
    assert.equal(scanExit({ findings, analyzerStatus: [] }, { baseline, update: true }), 0);
    assert.equal(scanExit({ findings, analyzerStatus: [] }, { baseline }), 0);
    assert.equal(scanExit({ findings: [], analyzerStatus: [{ status: 'crashed' }] }, { baseline, update: true }), 1);
    assert.equal(scanExit({ findings, analyzerStatus: [] }, { baseline }), 0);
    assert.ok(!readFileSync(baseline, 'utf8').includes('details'));
  });
});
