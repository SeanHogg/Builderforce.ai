import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadParser } from './oxcParse.mjs';
import { toolModelCalls } from './toolModelCalls.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const parse = loadParser(root);
const check = (code, file = 'frontend/src/streamChatCompletion.ts') => toolModelCalls(file, parse(file, code));

test('regression: tool requests outside registered transports fail through aliases, spreads, SDK and HTTP calls', () => {
  for (const code of [
    "import { streamChatCompletion as send } from 'x'; send({ tools })",
    'const req = { messages, ...(enabled && { tools: list }) }; model.complete(req)',
    'const req = { tools: specs }; await chat({ ...req, messages })',
    'openai.chat.completions.create({ messages, tools })',
    "fetch('/v1/chat/completions', {body: JSON.stringify({messages, tools})})",
    'const send = gateway.complete; send({ messages, tools })',
  ]) assert.equal(check(code).length, 1, code);
});

test('only registered paths own tool calls, configuration and plain chat remain legal', () => {
  const code = 'stream({messages, tools})';
  assert.equal(check(code, 'packages/brain-embedded/src/streamChatCompletion.ts').length, 0);
  assert.equal(check(code).length, 1);
  assert.equal(check('startRun(key, {tools, stream}); model.complete({messages}); // tools').length, 0);
});

// The retired standalone `worker/` package is no longer a scan root; the API, which now serves its host, is.
test('regression: Chrome and webview must use startRun, and the API is scanned', t => {
  const folder = mkdtempSync(join(tmpdir(), 'execution-scopes-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const sources = {
    'clients/chrome/src': "import {openRun as run} from '@builderforce/agent-run'",
    'clients/vscode/webview/src': "import {startEngineRun} from '@seanhogg/builderforce-brain-embedded'",
    'api/src': 'model.complete({tools})',
  };
  for (const [dir, code] of Object.entries(sources)) {
    mkdirSync(join(folder, dir), { recursive: true });
    writeFileSync(join(folder, dir, 'driver.ts'), code);
  }
  const result = spawnSync(process.execPath, [join(root, 'scripts/check-one-execution.mjs'), '--enforce'], {
    env: { ...process.env, ONE_EXECUTION_ROOT: folder }, encoding: 'utf8',
  });
  assert.equal(result.status, 1, result.stderr);
  for (const dir of Object.keys(sources)) assert.ok(result.stdout.includes(dir + '/driver.ts'), result.stdout);
});
