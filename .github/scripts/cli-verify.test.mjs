import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const workflow = readFileSync(new URL('../workflows/cli-verify.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const [publicJobs, writeJob] = workflow.split('\n  deprecate:\n');
const install = publicJobs.split('\n  install:\n')[1];

test('a manual main dispatch must pass both clean installs before writing notices', () => {
  assert.doesNotMatch(workflow, /actions\/checkout|id-token|inputs:|continue-on-error/);
  assert.match(workflow, /permissions:\n  contents: read\n/);
  assert.match(workflow, /test "\$head" = "\$GITHUB_SHA"/);
  assert.match(workflow, /agent-runtime\/package.json\?ref=\$head/);
  assert.match(workflow, /29\|\[3-9\]\[0-9\]\|\[1-9\]\[0-9\]\{2,\}/);
  assert.doesNotMatch(publicJobs, /secrets\.|NPM_TOKEN|NODE_AUTH_TOKEN/);
  assert.doesNotMatch(install, /github\.token|GH_TOKEN|\*github/);
  assert.match(install, /os: \[ubuntu-latest, windows-latest\]/);
  assert.match(install, /mktemp -d[\s\S]*npm install --global --prefix "\$folder".*--ignore-scripts=false/);
  assert.match(install, /@seanhogg\/builderforce-agents@\$VERSION/);
  assert.match(install, /"\$command" --version/);
  assert.match(writeJob, /needs: \[resolve, install\]\n    if: github.event_name == 'workflow_dispatch' && github.ref == 'refs\/heads\/main'\n/);
  assert.doesNotMatch(writeJob, /npm (?:install|exec|publish|ci)|--version|builderforce\.mjs/);
  assert.equal(workflow.match(/secrets\./g).length, 1);
  assert.match(writeJob, /run: \*declared[\s\S]+run: \*registry[\s\S]+secrets\.NPM_TOKEN[\s\S]+CONFIRM: 'yes'\n +run: \*registry/);
  assert.deepEqual(writeJob.match(/npm deprecate [^;]+/g), [27, 28].map(n =>
    'npm deprecate @seanhogg/builderforce-agents@2026.10.' + n + ' "$NOTICE"'));
});

// Execute the actual inline registry check against fixtures. No network or credentials.
const body = workflow.split("<<'NODE'\n")[1].split('\n          NODE')[0];
const name = '@seanhogg/builderforce-agents';
const version = '2026.10.31';
const integrity = 'sha512-' + Buffer.alloc(64).toString('base64');
const env = { DECLARED: version, VERIFIED: version, INTEGRITY: integrity, NOTICE: 'Upgrade' };

async function check({ old27, old28, deprecated, branch = 'main', overrides } = {}) {
  const versions = Object.fromEntries([27, 28, 31].map(n => {
    const v = '2026.10.' + n;
    return [v, { name, version: v, deprecated: { 27: old27, 28: old28, 31: deprecated }[n], dist: { integrity } }];
  }));
  const source = { repository: 'https://github.com/SeanHogg/Builderforce.ai', ref: 'refs/heads/' + branch, path: '.github/workflows/release.yml' };
  const payload = Buffer.from(JSON.stringify({
    predicate: { buildDefinition: { externalParameters: { workflow: source } } },
    subject: [{ digest: { sha512: '0'.repeat(128) } }],
  })).toString('base64');
  const responses = [
    { 'dist-tags': { latest: version }, versions },
    { attestations: [{ predicateType: 'https://slsa.dev/provenance/v1', bundle: { dsseEnvelope: { payload } } }] },
  ];
  const output = [];
  await runInNewContext('(async () => {\n' + body + '\n})()', {
    Buffer, process: { env: { ...env, ...overrides } }, console: { log: s => output.push(s) },
    fetch: async url => {
      assert.equal(new URL(url).origin, 'https://registry.npmjs.org');
      return { ok: true, json: () => responses.shift() };
    },
  });
  return output.slice(0, 2);
}

test('a different, deprecated or unverified release blocks the change', async () => {
  await assert.rejects(check({ deprecated: 'withdrawn' }), /Public latest/);
  await assert.rejects(check({ overrides: { DECLARED: '2026.10.32' } }), /Public latest/);
  await assert.rejects(check({ overrides: { VERIFIED: '2026.10.30' } }), /Verified release changed/);
  await assert.rejects(check({ overrides: { INTEGRITY: 'changed' } }), /Verified release changed/);
  await assert.rejects(check({ branch: 'another' }), /Release workflow/);
});

test('retry skips matching notices, refuses conflicts and verifies both public notices', async () => {
  assert.deepEqual(await check(), ['pending27=true', 'pending28=true']);
  assert.deepEqual(await check({ old27: env.NOTICE }), ['pending27=false', 'pending28=true']);
  await assert.rejects(check({ old28: 'different' }), /Conflicting/);
  const overrides = { CONFIRM: 'yes' };
  await assert.rejects(check({ old27: env.NOTICE, overrides }), /Notice missing/);
  assert.deepEqual(await check({ old27: env.NOTICE, old28: env.NOTICE, overrides }), ['pending27=false', 'pending28=false']);
});
