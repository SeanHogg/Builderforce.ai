/**
 * The `surface-driver` rule of `check:one-execution` (scripts/check-one-execution.mjs), pinned against fixture trees. Run with plain
 * `node --test`. The script is pointed at a temp tree with ONE_EXECUTION_ROOT; it exits 1 on a violation.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'check-one-execution.mjs');

/** Run the guard (enforce mode) over a fixture tree of `{ 'repo/relative/path.ts': 'source' }`. */
function runGuard(files) {
  const root = mkdtempSync(join(tmpdir(), 'one-execution-'));
  try {
    for (const [rel, text] of Object.entries(files)) {
      const absolute = join(root, ...rel.split('/'));
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(absolute, text);
    }
    const result = spawnSync(process.execPath, [script, '--enforce'], { env: { ...process.env, ONE_EXECUTION_ROOT: root }, encoding: 'utf8' });
    return { status: result.status, out: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('a frontend source file importing openRun through the package name fails', () => {
  const r = runGuard({ 'frontend/src/a.ts': "import { openRun } from '@builderforce/agent-run';\nopenRun();\n" });
  assert.equal(r.status, 1);
  assert.match(r.out, /frontend\/src\/a\.ts/);
});

test('a frontend source file importing openRun through a relative path fails', () => {
  const r = runGuard({ 'frontend/src/deep/a.ts': "import { openRun } from '../../../packages/agent-run/src/openRun';\nopenRun();\n" });
  assert.equal(r.status, 1);
  assert.match(r.out, /frontend\/src\/deep\/a\.ts/);
});

test('a frontend test file importing openRun passes', () => {
  const r = runGuard({ 'frontend/src/a.test.ts': "import { openRun } from '@builderforce/agent-run';\nopenRun();\n" });
  assert.equal(r.status, 0, r.out);
});

test('regression: an agent-runtime file importing node-llama-cpp is a second model stack (OWN-G011)', () => {
  const r = runGuard({ 'agent-runtime/src/agents/gguf.ts': "export const load = () => import('node-llama-cpp');\n" });
  assert.equal(r.status, 1);
  assert.match(r.out, /agent-runtime\/src\/agents\/gguf\.ts -> node-llama-cpp/);
});

test('an agent-runtime file reaching an ollama-stream module by a relative path fails', () => {
  const r = runGuard({ 'agent-runtime/src/agents/run/attempt.ts': "import { createOllamaStreamFn } from '../ollama-stream.js';\ncreateOllamaStreamFn('x');\n" });
  assert.equal(r.status, 1);
  assert.match(r.out, /second model-dispatch stack/i);
});

test("an agent-runtime file naming Ollama's native chat path fails", () => {
  const r = runGuard({ 'agent-runtime/src/agents/probe.ts': "export const url = (base: string) => `${base}/api/chat`;\n" });
  assert.equal(r.status, 1);
  assert.match(r.out, /agent-runtime\/src\/agents\/probe\.ts -> Ollama native chat path/);
});

test('an allowlisted agent-runtime file naming the native path passes, and a test file is never a second stack', () => {
  const r = runGuard({
    'agent-runtime/src/infra/host-egress.ts': "export const OLLAMA_LOCAL_EGRESS_PATH = '/api/chat';\n",
    'agent-runtime/src/agents/probe.test.ts': "import 'node-llama-cpp';\nexport const url = '/api/chat';\n",
  });
  assert.equal(r.status, 0, r.out);
});

test('a stale SECOND_STACK_ALLOWLIST entry (the file exists, no longer names the path) fails', () => {
  const r = runGuard({ 'agent-runtime/src/infra/host-egress.ts': "export const OLLAMA_LOCAL_EGRESS_PATH = '/v1/chat/completions';\n" });
  assert.equal(r.status, 1);
  assert.match(r.out, /SECOND_STACK_ALLOWLIST entries[\s\S]*agent-runtime\/src\/infra\/host-egress\.ts/);
});

test('outside agent-runtime the model-stack rule does not apply', () => {
  const r = runGuard({ 'packages/local-inference/src/ollama.ts': "export const url = '/api/chat';\n" });
  assert.equal(r.status, 0, r.out);
});

test('brain-embedded importing openRun passes', () => {
  const r = runGuard({ 'packages/brain-embedded/src/startRun.ts': "import { openRun } from '@builderforce/agent-run';\nopenRun();\n" });
  assert.equal(r.status, 0, r.out);
});
