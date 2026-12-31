import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = (name) =>
  readFileSync(new URL(`../workflows/${name}.yml`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const bench = workflow('bench-baileys-7');

test('the WhatsApp kit runs only on a test branch without publishing or passing secrets', () => {
  assert.match(bench, /on:\n  push:\n    branches: \['bench\/baileys-test-\*'\]\n\nconcurrency:/);
  assert.match(bench, /uses: \.\/\.github\/workflows\/agent-release.yml[\s\S]*with:\n      publish: false/);
  assert.doesNotMatch(bench, /secrets:|secrets\.|publish: true|npm publish|channels login/);
});

test('the kit ships the tested tarball with a verified digest and no generated state', () => {
  assert.match(workflow('agent-release'), /value: \$\{\{ jobs\.package-agents\.outputs\.sha256 \}\}/);
  assert.match(bench, /needs: \[guards, runtime\]/);
  assert.match(bench, /uses: \.\/\.github\/actions\/verified-artifact[\s\S]*sha256: \$\{\{ needs\.runtime\.outputs\.sha256 \}\}/);
  assert.match(bench, /TARBALL: \$\{\{ steps\.tarball\.outputs\.path \}\}/);
  assert.match(bench, /cp "\$TARBALL" "\$RUNNER_TEMP\/kit\/builderforce-agents.tgz"/);
  assert.match(bench, /path: \$\{\{ runner.temp \}\}\/kit\//);
  assert.doesNotMatch(bench, /pnpm pack|Get-Content gateway.log/);
});

test('the isolated Windows kit checks the same Baileys version it advertises', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../agent-runtime/package.json', import.meta.url), 'utf8'));
  const version = manifest.dependencies['@whiskeysockets/baileys'];
  assert.equal(version, '7.3.1');
  assert.ok(bench.includes(`npm ls '@whiskeysockets/baileys@${version}' --all`));
  assert.ok(readFileSync(new URL('../bench-whatsapp-test/README.txt', import.meta.url), 'utf8').includes(`Baileys ${version}`));
});
