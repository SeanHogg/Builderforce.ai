import { describe, expect, it } from 'vitest';
import { advanceLiveProjectEvermind, PROJECT_EVERMIND_FILES } from './advanceLiveEvermind';
import { registerArtifact } from './registerArtifact';
import { registerExistingArtifact } from './registerExistingArtifact';
import { projectEvermindRef } from '../llm/projectEvermind/head';
import { FakeArtifactRepository, FakeBlobStore, FakeSpanSink, FakeTenantModels, evermindBytes, jsonBytes, steppingClock } from './modelArtifactFakes.testUtil';

async function harness() {
  const repo = new FakeArtifactRepository();
  const blobs = new FakeBlobStore();
  const models = new FakeTenantModels();
  const spans = new FakeSpanSink();
  const clock = steppingClock();
  let n = 0;
  const deps = {
    artifacts: { repo, blobs, spans, clock, newId: () => `art-${++n}` },
    register: { artifacts: repo, models, spans, clock },
  };
  /** What the learning loop writes for one version. */
  const writeVersion = async (version: number, tokenizer: unknown = { model: { type: 'BPE' } }) => {
    const prefix = projectEvermindRef(7, 3, version);
    await blobs.put(`${prefix}/model.evermind`, evermindBytes(), 'application/octet-stream');
    await blobs.put(`${prefix}/tokenizer.json`, jsonBytes(tokenizer), 'application/json');
    return prefix;
  };
  return { repo, blobs, models, spans, deps, writeVersion };
}

describe('advanceLiveProjectEvermind (Project Evermind joins the registry)', () => {
  it('registers the first version as an artifact and creates the live row for the project', async () => {
    const { deps, repo, models, writeVersion } = await harness();
    const prefix = await writeVersion(1);
    const result = await advanceLiveProjectEvermind(deps, { tenantId: 7, projectId: 3, version: 1, name: 'Acme Evermind' });
    expect(result.ok).toBe(true);
    const artifact = await repo.findByPrefix(7, prefix);
    expect(artifact).toMatchObject({ format: 'evermind', r2Prefix: prefix });
    expect(artifact!.manifest.files.map((f) => f.path).sort()).toEqual([...PROJECT_EVERMIND_FILES].sort());
    expect(artifact!.manifest.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256 ?? ''))).toBe(true);
    const live = await models.findLiveForProject(7, 3);
    expect(live).toMatchObject({ name: 'Acme Evermind', live: true, projectId: 3, artifactId: artifact!.id });
  });

  it('regression: a new version RE-POINTS the existing live row (no second row)', async () => {
    const { deps, repo, models, writeVersion } = await harness();
    await writeVersion(1);
    await advanceLiveProjectEvermind(deps, { tenantId: 7, projectId: 3, version: 1 });
    const first = await models.findLiveForProject(7, 3);
    const prefix2 = await writeVersion(2);
    const result = await advanceLiveProjectEvermind(deps, { tenantId: 7, projectId: 3, version: 2 });
    expect(result.ok).toBe(true);
    const v2 = await repo.findByPrefix(7, prefix2);
    const live = await models.findLiveForProject(7, 3);
    expect(live!.id).toBe(first!.id);
    expect(live!.artifactId).toBe(v2!.id);
    expect(live!.trainedModelRef).toBe(prefix2);
    expect([...models.rows.values()].filter((m) => m.live)).toHaveLength(1);
  });

  it('regression: emits own_model.artifact then own_model.register with live = true, on one trace', async () => {
    const { deps, spans, writeVersion } = await harness();
    await writeVersion(1);
    await advanceLiveProjectEvermind(deps, { tenantId: 7, projectId: 3, version: 1 });
    expect(spans.spans.map((s) => s.span.kind)).toEqual(['own_model.artifact', 'own_model.register']);
    const [artifactSpan, registerSpan] = spans.spans.map((s) => s.span);
    expect(registerSpan!.traceId).toBe(artifactSpan!.traceId);
    expect(registerSpan!.attributes).toMatchObject({ format: 'evermind', live: true });
    expect(registerSpan!.attributes.missingMetrics).toBeUndefined();
    expect(artifactSpan!.attributes.missingMetrics).toBeUndefined();
  });

  it('is idempotent by prefix: the same version twice keeps one artifact row', async () => {
    const { deps, repo, writeVersion } = await harness();
    await writeVersion(1);
    await advanceLiveProjectEvermind(deps, { tenantId: 7, projectId: 3, version: 1 });
    await advanceLiveProjectEvermind(deps, { tenantId: 7, projectId: 3, version: 1 });
    expect(repo.rows.size).toBe(1);
  });

  it('refuses version 0 and a version whose files are not in storage', async () => {
    const { deps, models } = await harness();
    expect(await advanceLiveProjectEvermind(deps, { tenantId: 7, projectId: 3, version: 0 })).toMatchObject({ ok: false, code: 'not_seeded' });
    expect(await advanceLiveProjectEvermind(deps, { tenantId: 7, projectId: 3, version: 4 })).toMatchObject({ ok: false, code: 'missing_file' });
    expect(models.rows.size).toBe(0);
  });
});

describe('registerExistingArtifact', () => {
  it('refuses bytes that fail the format validator, and reports it on the span', async () => {
    const { deps, blobs, spans, repo } = await harness();
    await blobs.put('evermind/x/model.evermind', new Uint8Array([1, 2, 3, 4, 5]), 'application/octet-stream');
    const result = await registerExistingArtifact(deps.artifacts, { tenantId: 7, format: 'evermind', r2Prefix: 'evermind/x', paths: ['model.evermind'] });
    expect(result).toMatchObject({ ok: false, code: 'invalid_files' });
    expect(repo.rows.size).toBe(0);
    expect(spans.spans[0]!.span.error).toMatch(/^invalid_files/);
  });
});

describe('registerArtifact — live registration', () => {
  it('creates the live row named Project Evermind when no name is given, and re-points it after', async () => {
    const { deps, models, writeVersion } = await harness();
    const p1 = await writeVersion(1);
    const p2 = await writeVersion(2);
    const a1 = await registerExistingArtifact(deps.artifacts, { tenantId: 7, format: 'evermind', r2Prefix: p1, paths: PROJECT_EVERMIND_FILES });
    const a2 = await registerExistingArtifact(deps.artifacts, { tenantId: 7, format: 'evermind', r2Prefix: p2, paths: PROJECT_EVERMIND_FILES });
    if (!a1.ok || !a2.ok) throw new Error('fixture');
    const created = await registerArtifact(deps.register, { tenantId: 7, artifactId: a1.artifact.id, liveProjectId: 3 });
    expect(created.ok && created.model).toMatchObject({ name: 'Project Evermind', live: true, projectId: 3 });
    const moved = await registerArtifact(deps.register, { tenantId: 7, artifactId: a2.artifact.id, liveProjectId: 3 });
    expect(moved.ok && moved.model.id).toBe(created.ok && created.model.id);
    expect(moved.ok && moved.model.artifactId).toBe(a2.artifact.id);
  });
});
