/**
 * In-memory fakes of the dataset ports (`datasetPorts.ts`, `sources/datasetSource.ts`). Shared by
 * the dataset and eval use-case tests.
 */
import type { StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import type { DatasetBlobStore, DatasetPatch, DatasetRecord, DatasetRepository, NewDatasetRecord } from './datasetPorts';
import type { DatasetSourcePorts, GeneratedExample } from './sources/datasetSource';
import type { DatasetFilter, SftRecord } from './trainingDataset';

export class FakeDatasetRepository implements DatasetRepository {
  readonly rows = new Map<string, DatasetRecord>();
  /** project id → tenant id; a project not listed belongs to no tenant. */
  readonly projectTenant = new Map<number, number>();
  failInsert: Error | null = null;

  async insert(record: NewDatasetRecord): Promise<void> {
    if (this.failInsert) throw this.failInsert;
    this.rows.set(record.id, { ...record });
  }
  async update(id: string, patch: DatasetPatch): Promise<void> {
    const row = this.rows.get(id);
    if (row) this.rows.set(id, { ...row, ...patch });
  }
  async findForTenant(tenantId: number, id: string): Promise<DatasetRecord | null> {
    const row = this.rows.get(id);
    return row && this.projectTenant.get(row.projectId) === tenantId ? row : null;
  }
}

export class FakeDatasetBlobs implements DatasetBlobStore {
  readonly objects = new Map<string, { text: string; contentType: string }>();
  failPut = false;
  async putText(key: string, text: string, contentType: string): Promise<void> {
    if (this.failPut) throw new Error('r2 put failed');
    this.objects.set(key, { text, contentType });
  }
  async getText(key: string): Promise<string | null> {
    return this.objects.get(key)?.text ?? null;
  }
  async exists(key: string): Promise<boolean> {
    return this.objects.has(key);
  }
}

export function storedFact(key: string, content: string, path?: string): StoredFact {
  return {
    key,
    content,
    source: path ? `src:root::${path}` : 'src:root',
    importance: 1,
    origin: 'model' as StoredFact['origin'],
    fileAnchors: path ? [{ path }] : [],
  };
}

export interface FakeSourceState {
  scopes: Array<{ rootId: string; title: string }>;
  facts: Record<string, StoredFact[]>;
  sft: SftRecord[];
  sftFilters: DatasetFilter[];
  generated: { ok: true; examples: GeneratedExample[] } | { ok: false; error: string };
  generateCalls: Array<{ prompt: string; count: number }>;
}

/** Source ports over plain state the test sets. */
export function fakeSourcePorts(state: Partial<FakeSourceState> = {}): { ports: DatasetSourcePorts; state: FakeSourceState } {
  const s: FakeSourceState = {
    scopes: [],
    facts: {},
    sft: [],
    sftFilters: [],
    generated: { ok: true, examples: [] },
    generateCalls: [],
    ...state,
  };
  return {
    state: s,
    ports: {
      knowledge: {
        scopes: async () => s.scopes,
        facts: async (_tenantId, _projectId, rootIds) => new Map(rootIds.flatMap((id) => (s.facts[id] ? [[id, s.facts[id]] as const] : []))),
      },
      runTraces: {
        sft: async (_tenantId, filter) => {
          s.sftFilters.push(filter);
          return s.sft;
        },
      },
      generator: {
        generate: async (_tenantId, prompt, count) => {
          s.generateCalls.push({ prompt, count });
          return s.generated;
        },
      },
    },
  };
}
