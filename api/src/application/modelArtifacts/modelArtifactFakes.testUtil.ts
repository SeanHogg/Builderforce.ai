/**
 * In-memory fakes of the Own Model artifact ports, plus byte fixtures for each format's
 * magic. Shared by the modelArtifacts use-case tests.
 */
import type { ArtifactFormat, OwnModelSpan } from '@builderforce/model-artifact';
import type {
  ArtifactBlob,
  ArtifactBlobStore,
  ArtifactMultipartStore,
  ArtifactRecord,
  ArtifactRepository,
  ArtifactStoredPart,
  ArtifactUploadedPart,
  NewArtifactRecord,
} from './artifactRepository';
import { sha256HexBytes } from '../../domain/shared/hash';
import type { OwnModelSpanSink } from './ownModelSpanSink';
import type { TenantModelWriter } from './registerArtifact';
import { evalPairKey, type EvalPair, type EvalVerdictRecord, type ModelEvalRecord, type ModelEvalRepository, type NewModelEvalRecord } from './modelEvalRepository';
import { evalIsPromotable, evalSourceOf, optimizationVeto } from './promotionGate';
import type { TenantModelInput, TenantModelView } from '../llm/tenantModelService';

// ── bytes ───────────────────────────────────────────────────────────────────

const ascii = (text: string): number[] => [...text].map((ch) => ch.charCodeAt(0));

function u32(value: number): number[] {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return [...out];
}

function u64(value: number): number[] {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, BigInt(value), true);
  return [...out];
}

const ggufString = (text: string): number[] => [...u64(text.length), ...ascii(text)];
const GGUF_STRING_TYPE = 8;

/** A GGUF v3 header whose only KV is `general.architecture = arch` (omitted when null). */
export function ggufBytes(arch: string | null): Uint8Array {
  const kvs = arch ? [[...ggufString('general.architecture'), ...u32(GGUF_STRING_TYPE), ...ggufString(arch)]] : [];
  return new Uint8Array([...ascii('GGUF'), ...u32(3), ...u64(0), ...u64(kvs.length), ...kvs.flat()]);
}

/** The EVM1 magic (written little-endian) and a few body bytes. */
export function evermindBytes(): Uint8Array {
  return new Uint8Array([...u32(0x45564d31), 1, 2, 3, 4]);
}

export function safetensorsBytes(): Uint8Array {
  const header = new TextEncoder().encode('{"__metadata__":{}}');
  return new Uint8Array([...u64(header.length), ...header]);
}

export const jsonBytes = (value: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(value));

/** A PEFT LoRA adapter's safetensors: one A and one B tensor whose offsets fit the 16 data bytes after the header. */
export function loraSafetensorsBytes(): Uint8Array {
  const header = new TextEncoder().encode(JSON.stringify({
    'base.layers.0.q_proj.lora_A.weight': { dtype: 'F32', shape: [1, 2], data_offsets: [0, 8] },
    'base.layers.0.q_proj.lora_B.weight': { dtype: 'F32', shape: [2, 1], data_offsets: [8, 16] },
  }));
  return new Uint8Array([...u64(header.length), ...header, ...new Uint8Array(16)]);
}

/** The two files of a valid `lora-adapter` bundle, as PEFT writes them (the type is in the config). */
export function loraAdapterFiles(): { config: Uint8Array; weights: Uint8Array } {
  return { config: jsonBytes({ peft_type: 'LORA', r: 8 }), weights: loraSafetensorsBytes() };
}

// ── ports ───────────────────────────────────────────────────────────────────

export class FakeArtifactRepository implements ArtifactRepository {
  readonly rows = new Map<string, ArtifactRecord>();
  failInsert: Error | null = null;

  async insert(record: NewArtifactRecord): Promise<ArtifactRecord> {
    if (this.failInsert) throw this.failInsert;
    const row = { ...record, createdAt: new Date('2026-12-23T00:00:00Z') };
    this.rows.set(row.id, row);
    return row;
  }
  async findById(tenantId: number, id: string): Promise<ArtifactRecord | null> {
    const row = this.rows.get(id);
    return row && row.tenantId === tenantId ? row : null;
  }
  async findByPrefix(tenantId: number, r2Prefix: string): Promise<ArtifactRecord | null> {
    return [...this.rows.values()].find((r) => r.tenantId === tenantId && r.r2Prefix === r2Prefix) ?? null;
  }
  async listForTenant(tenantId: number, limit: number): Promise<ArtifactRecord[]> {
    return [...this.rows.values()].filter((r) => r.tenantId === tenantId).slice(0, limit);
  }
  async delete(tenantId: number, id: string): Promise<boolean> {
    const row = await this.findById(tenantId, id);
    return row ? this.rows.delete(id) : false;
  }
}

export class FakeBlobStore implements ArtifactBlobStore {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  /** Fail the put of this many-th file (1-based); 0 = never. */
  failOnPut = 0;
  private puts = 0;

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    this.puts += 1;
    if (this.failOnPut && this.puts === this.failOnPut) throw new Error('r2 put failed');
    this.objects.set(key, { bytes, contentType });
  }
  async get(key: string): Promise<ArtifactBlob | null> {
    const obj = this.objects.get(key);
    if (!obj) return null;
    return { body: new Blob([obj.bytes]).stream(), size: obj.bytes.byteLength, contentType: obj.contentType };
  }
  async delete(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.objects.delete(key);
  }
}

/**
 * R2 multipart over a {@link FakeBlobStore}: parts are held per upload until `complete`
 * concatenates them (in part order, as R2 does) into the blob store.
 *
 * As R2: a part exists only once its WHOLE body arrived; the part stored LAST under a number replaces
 * the earlier one; every write gets its own etag (opaque: the same bytes sent twice differ); and a
 * complete naming an etag that is not the current one is refused as `InvalidPart` (10025).
 */
export class FakeMultipartStore implements ArtifactMultipartStore {
  readonly open = new Map<string, { key: string; contentType: string; parts: Map<number, { bytes: Uint8Array; etag: string; writes: number }> }>();
  readonly aborted: string[] = [];
  readonly completed: string[] = [];
  failComplete: Error | null = null;
  /** Awaited once a part's whole body arrived, before the part replaces the stored one (a slow commit). */
  beforePartStored: (() => Promise<void>) | null = null;
  private seq = 0;

  constructor(readonly blobs: FakeBlobStore) {}

  async create(key: string, contentType: string): Promise<{ uploadId: string }> {
    const uploadId = `mpu-${++this.seq}`;
    this.open.set(uploadId, { key, contentType, parts: new Map() });
    return { uploadId };
  }
  async uploadPart(key: string, uploadId: string, partNumber: number, body: ReadableStream<Uint8Array>, bytes: number): Promise<ArtifactStoredPart> {
    const upload = this.open.get(uploadId);
    if (!upload || upload.key !== key) throw new Error('no such multipart upload');
    const data = new Uint8Array(await new Response(body).arrayBuffer());
    // As R2's FixedLengthStream: a body of any other length than declared fails the part.
    if (data.byteLength !== bytes) throw new Error(`part body is ${data.byteLength} bytes, declared ${bytes}`);
    const sha256 = await sha256HexBytes(data);
    await this.beforePartStored?.();
    if (this.open.get(uploadId) !== upload) throw new Error('no such multipart upload');
    const writes = (upload.parts.get(partNumber)?.writes ?? 0) + 1;
    const etag = `etag-${uploadId}-${partNumber}${writes > 1 ? `-w${writes}` : ''}`;
    upload.parts.set(partNumber, { bytes: data, etag, writes });
    return { partNumber, etag, sha256 };
  }
  async complete(key: string, uploadId: string, parts: readonly ArtifactUploadedPart[]): Promise<void> {
    if (this.failComplete) throw this.failComplete;
    const upload = this.open.get(uploadId);
    if (!upload || upload.key !== key) throw new Error('no such multipart upload');
    const chunks = [...parts].sort((a, b) => a.partNumber - b.partNumber).map((p) => {
      const stored = upload.parts.get(p.partNumber);
      if (stored?.etag !== p.etag) throw new Error('completeMultipartUpload: One or more of the specified parts could not be found. (10025)');
      return stored.bytes;
    });
    const total = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
    let at = 0;
    for (const c of chunks) { total.set(c, at); at += c.byteLength; }
    await this.blobs.put(key, total, upload.contentType);
    this.open.delete(uploadId);
    this.completed.push(key);
  }
  async abort(key: string, uploadId: string): Promise<void> {
    const upload = this.open.get(uploadId);
    if (!upload || upload.key !== key) throw new Error('no such multipart upload');
    this.open.delete(uploadId);
    this.aborted.push(key);
  }
}

export class FakeSpanSink implements OwnModelSpanSink {
  readonly spans: Array<{ tenantId: number; span: OwnModelSpan }> = [];
  async write(tenantId: number, span: OwnModelSpan): Promise<void> {
    this.spans.push({ tenantId, span });
  }
}

/** A tenant-model writer over a map, shaped like `tenantModelView`. */
export class FakeTenantModels implements TenantModelWriter {
  readonly rows = new Map<string, TenantModelView>();
  private seq = 0;

  seed(tenantId: number, slug: string, extra: Partial<TenantModelView> = {}): TenantModelView {
    const view = this.view(tenantId, slug, { name: slug }, extra);
    this.rows.set(view.id, view);
    return view;
  }
  async findBySlug(tenantId: number, slug: string): Promise<TenantModelView | null> {
    return [...this.rows.values()].find((r) => r.slug === slug && this.tenantOf.get(r.id) === tenantId) ?? null;
  }
  async findLiveForProject(tenantId: number, projectId: number): Promise<TenantModelView | null> {
    return [...this.rows.values()].find((r) => r.live && r.projectId === projectId && this.tenantOf.get(r.id) === tenantId) ?? null;
  }
  async create(tenantId: number, _createdBy: string | null, input: TenantModelInput): Promise<TenantModelView | null> {
    const live = input.liveProjectId ? { live: true, projectId: input.liveProjectId } : {};
    const view = this.view(tenantId, input.name.toLowerCase().replace(/\s+/g, '-'), input, live);
    this.rows.set(view.id, view);
    return view;
  }
  async update(tenantId: number, id: string, input: Partial<TenantModelInput>): Promise<TenantModelView | null> {
    const row = this.rows.get(id);
    if (!row || this.tenantOf.get(id) !== tenantId) return null;
    const next = {
      ...row,
      ...(input.baseModel !== undefined ? { baseModel: input.baseModel ?? null } : {}),
      ...(input.trainedModelRef !== undefined ? { trainedModelRef: input.trainedModelRef ?? null } : {}),
      ...(input.artifactId !== undefined ? { artifactId: input.artifactId ?? null } : {}),
    };
    this.rows.set(id, next);
    return next;
  }

  private readonly tenantOf = new Map<string, number>();

  private view(tenantId: number, slug: string, input: Partial<TenantModelInput>, extra: Partial<TenantModelView> = {}): TenantModelView {
    this.seq += 1;
    const id = `tm-${this.seq}`;
    this.tenantOf.set(id, tenantId);
    return {
      id,
      slug,
      ref: `tenant_model:${slug}`,
      name: input.name ?? slug,
      baseModel: input.baseModel ?? null,
      systemPrompt: input.systemPrompt ?? null,
      params: {},
      personaId: null,
      providerKey: null,
      trainedModelRef: input.trainedModelRef ?? null,
      artifactId: input.artifactId ?? null,
      live: false,
      roles: [],
      projectId: null,
      visibility: input.visibility ?? 'tenant',
      updatedAt: new Date('2026-12-23T00:00:00Z'),
      ...extra,
    };
  }
}

/**
 * `model_evals` over an array; `latestFor` is the last inserted PROMOTABLE match — the db
 * repository's filter, by `evalIsPromotable`. `formats` stands in for the `model_artifacts`
 * join: an artifact with no format there counts server evals only.
 */
export class FakeModelEvals implements ModelEvalRepository {
  readonly rows: ModelEvalRecord[] = [];
  readonly formats = new Map<string, ArtifactFormat>();
  failInsert: Error | null = null;
  async insert(record: NewModelEvalRecord): Promise<ModelEvalRecord> {
    if (this.failInsert) throw this.failInsert;
    const row = { ...record, record: record.record ?? null, id: `eval-${this.rows.length + 1}`, createdAt: new Date('2026-12-23T00:00:00Z') };
    this.rows.push(row);
    return row;
  }
  private promotable(r: ModelEvalRecord): boolean {
    const format = this.formats.get(r.artifactId);
    return format ? evalIsPromotable(r, format) : evalSourceOf(r) === 'server';
  }
  async hasOptimizationVeto(tenantId: number, artifactId: string): Promise<boolean> {
    return this.rows.some(r => r.tenantId === tenantId && r.artifactId === artifactId && optimizationVeto(r.metrics));
  }
  async latestFor(tenantId: number, artifactId: string, datasetId: string): Promise<ModelEvalRecord | null> {
    if (await this.hasOptimizationVeto(tenantId, artifactId)) return null;
    return [...this.rows].reverse().find((r) => r.tenantId === tenantId && r.artifactId === artifactId && r.datasetId === datasetId && this.promotable(r)) ?? null;
  }
  /** As the SQL: the per-row samples and the full record are left out — a page reads summaries. */
  async latestForMany(tenantId: number, pairs: readonly EvalPair[]): Promise<Map<string, EvalVerdictRecord>> {
    const out = new Map<string, EvalVerdictRecord>();
    for (const pair of pairs) {
      const found = await this.latestFor(tenantId, pair.artifactId, pair.datasetId);
      if (!found) continue;
      const { rowScores: _samples, ...metrics } = found.metrics;
      const { record: _record, ...summary } = found;
      out.set(evalPairKey(pair), { ...summary, metrics });
    }
    return out;
  }
}

/** A clock that advances `step` ms on every read, so every measured duration is positive. */
export function steppingClock(start = 1_000_000, step = 5): () => number {
  let now = start - step;
  return () => (now += step);
}
