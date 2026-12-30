import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest } from '../../scripts/linkedPackages.mjs';
import { PUBLISH_REWRITE_KEYS, affectedBuilds, needsPnpmPack } from './affected-builds.mjs';

test('needsPnpmPack is true only when publishConfig rewrites a manifest field', () => {
  assert.equal(needsPnpmPack(undefined), false);
  assert.equal(needsPnpmPack({}), false);
  assert.equal(needsPnpmPack({ publishConfig: { access: 'public', registry: 'x', tag: 'next', provenance: true } }), false);
  assert.equal(needsPnpmPack({ publishConfig: { exports: undefined } }), false);
  for (const key of PUBLISH_REWRITE_KEYS) {
    assert.equal(needsPnpmPack({ publishConfig: { access: 'public', [key]: './dist/x' } }), true, key);
  }
  for (const key of ['exports', 'main', 'module', 'types', 'typings', 'bin', 'browser', 'typesVersions', 'esnext', 'es2015', 'unpkg', 'umd:main', 'cpu', 'os']) {
    assert.ok(PUBLISH_REWRITE_KEYS.includes(key), key);
  }
});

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
  const plan = affectedBuilds(['packages/studio/src/index.ts']);
  assert.equal(plan.frontend, true);
  assert.equal(plan.extension, true);
  assert.deepEqual(plan.npm.include.map(({ dir }) => dir), ['packages/studio']);
  assert.equal(affectedBuilds(['studio-old/src/index.ts']).frontend, false);
});

test('Chrome oracle changes do not queue a frontend deployment', () => {
  const plan = affectedBuilds(['clients/chrome/src/host/rovrRunHost.test.ts']);
  assert.equal(plan['verify-frontend'], true);
  assert.equal(plan.frontend, false);
});

test('manual runs include every scope and docs-only changes select docs', () => {
  const { npm, ...all } = affectedBuilds([], true);
  // Six npm packages: builderforce-insights (quality + replay), builderforce-sdk,
  // builderforce-studio (studio-embedded and voice folded in), builderforce-mcp,
  // builderforce-local-inference (the shared local-inference primitives, made public
  // deliberately so the in-browser runtime and the clients import ONE owner),
  // builderforce-agent-tools (the bundled build of the private packages/agent-tools).
  assert.equal(npm.include.length, 6);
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

test('a change to the agent-tools source selects its bundled npm release', () => {
  const { include } = affectedBuilds(['packages/agent-tools/src/index.ts']).npm;
  assert.deepEqual(include.map(({ package: name }) => name), ['@seanhogg/builderforce-agent-tools']);
  assert.equal(include[0]['pack-with-pnpm'], true);
  assert.equal(include[0]['stage-on-oidc-denial'], true);
});

test('changes to the private career and diagnostics sources rebuild the public Agent Tools package', () => {
  for (const dir of ['packages/creation-canvas-contract', 'packages/resume-ai', 'packages/score-math']) {
    const jobs = affectedBuilds([dir + '/src/index.ts']).npm.include;
    const publisher = jobs.find(job => job.package === '@seanhogg/builderforce-agent-tools');
    assert.ok(publisher?.sources.includes(dir), dir);
  }
});

test('regression: a package whose publishConfig rewrites exports is packed with pnpm', () => {
  const job = affectedBuilds(['packages/local-inference/src/index.ts']).npm.include.find(
    ({ package: name }) => name === '@seanhogg/builderforce-local-inference',
  );
  assert.ok(job, 'local-inference job is selected');
  assert.equal(job['pack-with-pnpm'], true);
});

test('every npm package whose publishConfig rewrites the manifest is packed with pnpm', () => {
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
  const { include } = affectedBuilds([], true).npm;
  assert.ok(include.length > 0);
  for (const job of include) {
    const manifest = readManifest(path.resolve(repoRoot, job.dir));
    assert.ok(manifest, `${job.dir} has a readable package.json`);
    const rewrites = PUBLISH_REWRITE_KEYS.some((key) => manifest.publishConfig?.[key] !== undefined);
    // regression: single root pnpm workspace (2026-12-16) — a `workspace:` specifier also needs pnpm pack (it alone
    // replaces it with the real version), so a package is packed with pnpm when either holds.
    const workspaceSpecs = Object.values({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies, ...manifest.peerDependencies })
      .some((spec) => spec.startsWith('workspace:'));
    assert.equal(job['pack-with-pnpm'] === true, rewrites || workspaceSpecs, `${job.package} pack-with-pnpm matches its publishConfig`);
  }
});

test('needsPnpmPack is true when any dependency field names a workspace: package', () => {
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    assert.equal(needsPnpmPack({ [field]: { '@x/y': 'workspace:*' } }), true, field);
    assert.equal(needsPnpmPack({ [field]: { '@x/y': 'workspace:^' } }), true, field);
    assert.equal(needsPnpmPack({ [field]: { '@x/y': '^1.0.0' } }), false, field);
  }
  assert.equal(needsPnpmPack({ dependencies: { a: 'link:../a', b: 'file:../b' } }), false);
});

test('regression: studio (workspace: devDependencies) is packed with pnpm so no workspace: specifier is published', () => {
  const job = affectedBuilds(['packages/studio/package.json']).npm.include.find(({ package: name }) => name === '@seanhogg/builderforce-studio');
  assert.ok(job, 'studio job is selected');
  assert.equal(job['pack-with-pnpm'], true);
});

test('regression: insights stages its publish when OIDC grants only stage publish', () => {
  const job = affectedBuilds(['packages/insights-sdk/package.json']).npm.include.find(
    ({ package: name }) => name === '@seanhogg/builderforce-insights',
  );
  assert.ok(job, 'insights job is selected');
  assert.equal(job['stage-on-oidc-denial'], true);
});

test('regression: single root workspace (2026-12-16) — the root lockfile, workspace config and manifest select every build', () => {
  for (const file of ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'package.json']) {
    const { npm, ...plan } = affectedBuilds([file]);
    assert.ok(Object.values(plan).every(Boolean), `${file} selects every scope`);
    assert.equal(npm.include.length, 6, `${file} selects every npm package`);
  }
  // A package's own manifest is not a workspace install input: it selects only its dependents.
  assert.equal(affectedBuilds(['packages/studio/package.json']).api, false);
});

test('regression: single root workspace (2026-12-16) — workspace: dependencies are followed like links were', () => {
  // frontend depends on packages/sdk by `workspace:*`; a change there reaches the frontend and the extension's webview.
  const plan = affectedBuilds(['packages/sdk/src/index.ts']);
  assert.equal(plan.frontend, true);
  assert.deepEqual(plan.npm.include.map(({ dir }) => dir), ['packages/sdk']);
  // The .NET bundle mirror follows the frontend manifest (and, through sharedBuild, the root lockfile).
  assert.equal(affectedBuilds(['frontend/package.json']).dotnet, true);
  assert.equal(affectedBuilds(['frontend/src/app/page.tsx']).dotnet, false);
});

test('regression: libraries live under packages/', () => {
  // The Brain library selects exactly what it selected from the top level: its linked dependents,
  // not the shared-source consumers (api, kernel, documents) a `packages/*` change normally selects. The agent CLI is a
  // dependent: its build inlines the Brain's embedder adapter (agent-runtime/scripts/bfiEmbedderSource.ts).
  const plan = affectedBuilds(['packages/brain-embedded/src/x.ts']);
  const selected = Object.fromEntries(Object.entries(plan).filter(([key]) => key !== 'npm'));
  assert.deepEqual(selected, {
    api: false,
    documents: false,
    frontend: true,
    'verify-frontend': true,
    extension: true,
    agent: true,
    kernel: false,
    webdit: false,
    distribution: false,
    mcp: false,
    cdn: false,
    dotnet: false,
    action: false,
    help: false,
  });
  assert.deepEqual(plan.npm.include, []);

  // A change under the old top-level path selects nothing; a built package under packages/ selects its link-graph dependents only,
  // while a source-only package still selects the shared-source consumers.
  for (const library of ['brain-embedded', 'builderforce-embedded', 'sdk', 'insights-sdk', 'studio']) {
    assert.equal(affectedBuilds([`${library}/src/x.ts`]).frontend, false, `${library}/ is no longer a library`);
    const moved = affectedBuilds([`packages/${library}/src/x.ts`]);
    assert.equal(moved.api, false, `packages/${library} does not select the api`);
    assert.equal(moved.kernel, false, `packages/${library} does not select the kernel`);
  }
  assert.equal(affectedBuilds(['packages/agent-run/src/x.ts']).api, true);
});
