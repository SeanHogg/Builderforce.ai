/** Every lint config the native app builds name is in the repo. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const at = (path) => new URL(`../../${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');

/** Where the native builds name a config, and the folder the name is relative to. */
const REFERENCES = [
  { file: 'apps/ios/project.yml', from: 'apps/ios/', pattern: /--config "\$SRCROOT\/([^"]+)"/g },
  { file: 'apps/ios/.swiftlint.yml', from: 'apps/ios/', pattern: /^parent_config:\s*(\S+)/gm },
  { file: 'agent-runtime/package.json', from: 'agent-runtime/', pattern: /swift(?:format|lint)[^"&]*--config (\S+?)(?=[\s")])/g },
];

test('regression: every lint config the native builds name exists', () => {
  // regression: agent-runtime/.swiftformat was deleted while apps/ios/project.yml still passed it, so the iOS build failed.
  for (const { file, from, pattern } of REFERENCES) {
    const named = [...read(file).matchAll(pattern)].map((match) => match[1]);
    assert.ok(named.length > 0, `${file} names no lint config; update REFERENCES`);
    for (const config of named) assert.ok(existsSync(at(from + config)), `${file} names ${from}${config}, which is missing`);
  }
});

test('regression: a change to a shared lint config runs the native builds', () => {
  // regression: the workflow watched apps/ and Swabble/ only, so the deletion ran no native build.
  const workflow = read('.github/workflows/native-apps.yml');
  for (const config of ['agent-runtime/.swiftformat', 'agent-runtime/.swiftlint.yml']) {
    assert.equal(workflow.split(`- '${config}'`).length - 1, 2, `${config} is watched on push and on pull_request`);
  }
});
