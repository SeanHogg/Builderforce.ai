import { describe, expect, it } from 'vitest';
import { registerArtifact, type RegisterArtifactDeps } from './registerArtifact';
import { storeArtifact } from './storeArtifact';
import {
  FakeArtifactRepository,
  FakeBlobStore,
  FakeSpanSink,
  FakeTenantModels,
  evermindBytes,
  ggufBytes,
  steppingClock,
} from './modelArtifactFakes.testUtil';

const TRACE = 'fedcba9876543210fedcba9876543210';

async function harness() {
  const repo = new FakeArtifactRepository();
  const models = new FakeTenantModels();
  const spans = new FakeSpanSink();
  const clock = steppingClock();
  let n = 0;
  const store = { repo, blobs: new FakeBlobStore(), clock, newId: () => `art-${++n}` };
  const stored = async (format: 'evermind' | 'gguf') => {
    const files = format === 'evermind'
      ? [{ path: 'model.evermind', bytes: evermindBytes() }]
      : [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }];
    const r = await storeArtifact(store, { tenantId: 7, format, files, traceId: TRACE });
    if (!r.ok) throw new Error(r.reason);
    return r.artifact;
  };
  const deps: RegisterArtifactDeps = { artifacts: repo, models, spans, clock };
  return { repo, models, spans, deps, stored };
}

describe('registerArtifact', () => {
  it('creates a tenant model for an Evermind artifact, with the legacy base written alongside', async () => {
    const { deps, stored } = await harness();
    const artifact = await stored('evermind');
    const result = await registerArtifact(deps, { tenantId: 7, artifactId: artifact.id, name: 'Support Bot' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.artifactId).toBe(artifact.id);
    expect(result.model.baseModel).toBe('evermind/models/7/art-1');
    expect(result.model.trainedModelRef).toBe('models/7/art-1');
  });

  it('registers a GGUF with no cloud base (it runs on device)', async () => {
    const { deps, stored } = await harness();
    const artifact = await stored('gguf');
    const result = await registerArtifact(deps, { tenantId: 7, artifactId: artifact.id, name: 'Local Coder' });
    expect(result.ok && result.model.baseModel).toBeNull();
    expect(result.ok && result.model.artifactId).toBe(artifact.id);
  });

  it('re-points an existing slug at a new artifact', async () => {
    const { deps, models, stored } = await harness();
    const existing = models.seed(7, 'support-bot');
    const artifact = await stored('evermind');
    const result = await registerArtifact(deps, { tenantId: 7, artifactId: artifact.id, slug: 'support-bot' });
    expect(result.ok && result.model.id).toBe(existing.id);
    expect(models.rows.get(existing.id)?.artifactId).toBe(artifact.id);
  });

  it('refuses another tenant artifact, an unknown slug, and a create without a name', async () => {
    const { deps, stored } = await harness();
    const artifact = await stored('evermind');
    expect(await registerArtifact(deps, { tenantId: 8, artifactId: artifact.id, name: 'x' })).toMatchObject({ ok: false, code: 'artifact_not_found' });
    expect(await registerArtifact(deps, { tenantId: 7, artifactId: artifact.id, slug: 'nope' })).toMatchObject({ ok: false, code: 'model_not_found' });
    expect(await registerArtifact(deps, { tenantId: 7, artifactId: artifact.id })).toMatchObject({ ok: false, code: 'name_required' });
  });
});

describe('registerArtifact — own_model.register span (§4a)', () => {
  it('regression: emits ONE span on the artifact trace with format, live and promotionPassed', async () => {
    const { deps, spans, stored } = await harness();
    const artifact = await stored('evermind');
    await registerArtifact(deps, { tenantId: 7, artifactId: artifact.id, name: 'Bot', promotionPassed: true });
    expect(spans.spans).toHaveLength(1);
    const { span } = spans.spans[0]!;
    expect(span.kind).toBe('own_model.register');
    expect(span.traceId).toBe(TRACE);
    expect(span.error).toBeUndefined();
    expect(span.attributes).toMatchObject({ format: 'evermind', live: false, promotionPassed: true });
  });

  it('regression: emits its span with error set when registration fails', async () => {
    const { deps, spans } = await harness();
    await registerArtifact(deps, { tenantId: 7, artifactId: 'missing', name: 'Bot' });
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.error).toMatch(/^artifact_not_found/);
  });

  it('regression: a thrown write still emits the span, then re-throws', async () => {
    const { deps, spans, stored } = await harness();
    const artifact = await stored('evermind');
    const failing: RegisterArtifactDeps = { ...deps, models: { ...deps.models, create: async () => { throw new Error('db down'); } } };
    await expect(registerArtifact(failing, { tenantId: 7, artifactId: artifact.id, name: 'Bot' })).rejects.toThrow('db down');
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.error).toMatch(/register_failed/);
  });
});
