import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affectedBuilds } from './affected-builds.mjs';

test('a self-hosted runtime change selects its own release', () => {
  const { agent, api, frontend, extension, npm } = affectedBuilds(['agent-runtime/src/run/onPremAdapter.ts']);
  assert.equal(agent, true);
  assert.equal(api || frontend || extension, false);
  assert.deepEqual(npm.include, []);
});

test('a shared agent change verifies its consumers and the kernel', () => {
  const plan = affectedBuilds(['packages/agent-run/src/openRun.ts']);
  for (const scope of ['agent', 'api', 'frontend', 'extension', 'kernel']) assert.equal(plan[scope], true, scope);
});

test('changes follow linked dependencies and do not match similar names', () => {
  const plan = affectedBuilds(['studio/src/index.ts']);
  assert.equal(plan.frontend, true);
  assert.equal(plan.extension, true);
  assert.deepEqual(plan.npm.include.map(({ dir }) => dir), ['studio']);
  assert.equal(affectedBuilds(['studio-old/src/index.ts']).frontend, false);
});

test('Chrome oracle changes do not queue a frontend deployment', () => {
  const plan = affectedBuilds(['clients/chrome/src/host/rovrRunHost.test.ts']);
  assert.equal(plan['verify-frontend'], true);
  assert.equal(plan.frontend, false);
});

test('manual runs include every scope and docs-only changes select docs', () => {
  const { npm, ...all } = affectedBuilds([], true);
  // Five npm packages: builderforce-insights (quality + replay), builderforce-sdk,
  // builderforce-studio (studio-embedded and voice folded in), builderforce-mcp,
  // builderforce-local-inference (the shared local-inference primitives, made public
  // deliberately so the in-browser runtime and the clients import ONE owner).
  assert.equal(npm.include.length, 5);
  assert.ok(Object.values(all).every(Boolean));
  const { help, npm: docsNpm, ...other } = affectedBuilds(['docs-site/src/content/docs/index.md']);
  assert.equal(help, true);
  assert.deepEqual(docsNpm.include, []);
  assert.ok(Object.values(other).every((selected) => !selected));
});

test('changes to the MCP package or its bundled policy select its packed npm release', () => {
  for (const path of [
    'packages/builderforce-mcp/src/index.ts',
    'packages/secret-redaction/src/index.ts',
    'packages/tool-output-policy/src/index.ts',
  ]) {
    const [job] = affectedBuilds([path]).npm.include;
    assert.equal(job.package, '@seanhogg/builderforce-mcp');
    assert.equal(job['pack-with-pnpm'], true);
    assert.equal(job['stage-on-oidc-denial'], true);
  }
});

test('regression: insights stages its publish when OIDC grants only stage publish', () => {
  const job = affectedBuilds(['insights-sdk/package.json']).npm.include.find(
    ({ package: name }) => name === '@seanhogg/builderforce-insights',
  );
  assert.ok(job, 'insights job is selected');
  assert.equal(job['stage-on-oidc-denial'], true);
});
