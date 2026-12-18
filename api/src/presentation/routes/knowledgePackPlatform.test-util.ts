/**
 * The in-memory PLATFORM the pack-portability acceptance tests drive end to end (MEM-04 / MEM-13): the REAL knowledge
 * routes (`createProjectKnowledgeRoutes`: sync, scopes, search, graph, pack removal) over the sync fakes' world, reached
 * through the ONE knowledge client (`createKnowledgeClient`) that both the IDE and the browser use, with its `fetch` bound
 * to the router in-process. Nothing between the client and the application code is a double; only storage is.
 *
 * The test file must import `knowledgePackPlatform.mocks.test-util.ts` FIRST: it mocks the composition and the fact writer
 * onto `knowledgePackPlatform.holder.test-util.ts` (a mock factory cannot import this module).
 *
 * Also here: the IDE's EXPORT of a fixture folder (review → `packFromStore` → `.bfpack` bytes, the archive), its INSTALL
 * (admission + rebase → replace → `pushPortablePack`, the editor's upload flow), and the IDE's own recall of a pack.
 */
import { createKnowledgeClient, type KnowledgeClient } from '@builderforce/knowledge-client';
import {
  installablePack, packFromStore, packGraph, parsePack, pushPortablePack, runKnowledgeReview, serializePack, sourcePathOf,
  type PackProvenance, type PortableKnowledgePack,
} from '@builderforce/agent-tools/knowledge';
import { encodePack, ZERO_DIGEST, type Pack, type PackFileRow } from '@seanhogg/builderforce-memory/knowledge/pack';
import {
  createKnowledgeIndexRegistry, packRetrievalPort, platformPackRegistry, platformPackRetrieval, withPacks, type Recall,
} from '@builderforce/agent-tools/knowledge-index';
import { hashText, InMemoryIngestManifest } from '@seanhogg/builderforce-memory/ingest';
import { localSnapshotStore, srcRef, type DirectorySource, type Extracted, type LocalSnapshotStore } from '@seanhogg/builderforce-memory/knowledge';
import { TenantRole } from '../../domain/shared/types';
import type { KnowledgeGraphDeps } from '../../application/knowledge/getKnowledgeGraph';
import type { KnowledgePorts } from '../../application/knowledge/knowledgeComposition';
import { r2KnowledgeIndexPort } from '../../application/knowledge/knowledgeIndexPort';
import type { ExtractedCachePort, KnowledgeScope, KnowledgeStorePort } from '../../application/knowledge/knowledgePorts';
import type { ApplyDeps } from '../../application/knowledge/sync/applyKnowledgePack';
import { atomically, fakeExtracted, fakeLedger, fakeStore, fakeSync, newWorld, type World } from '../../application/knowledge/sync/syncFakes.test-util';
import type { FrontDoor } from '../middleware/frontDoor';
import { held } from './knowledgePackPlatform.holder.test-util';
import { createProjectKnowledgeRoutes } from './projectKnowledgeRoutes';

/** A project folder: docs a team writes. */
export const PROJECT_FILES: Record<string, string> = {
  'README.md': '# Atlas service\n\nAtlas ingests telemetry from the fleet and stores it for a year.\n',
  'docs/billing.md': '# Billing\n\nInvoices are reconciled nightly by the ledger job.\n\n## Refunds\n\nRefunds are approved by the finance lead within five days.\n',
};

/** Values that must never travel inside an archive. */
export const ENV_SECRETS = ['s3cr3t-env-value-123', 'hunter2-compose-secret', 'ghp_abcdefghijklmnopqrstuvwxyz0123456789', '/home/ada'] as const;

/** An environment folder: the deploy descriptors the code pack's deploy parser reads as environment facts, holding live credentials. */
export const ENVIRONMENT_FILES: Record<string, string> = {
  'Dockerfile': `FROM node:20-alpine\nENV NODE_ENV=production\nENV API_TOKEN=${ENV_SECRETS[0]}\nEXPOSE 8080\nCMD ["node", "server.js"]\n`,
  'docker-compose.yml': `services:\n  gateway:\n    image: atlas/gateway:1.4\n    ports:\n      - "8080:8080"\n    environment:\n      DB_PASSWORD: ${ENV_SECRETS[1]}\n      LOG_LEVEL: info\n`,
  'DEPLOY.md': `# Deploy\n\nThe gateway runs on port 8080 behind the edge proxy.\n\n## Credentials\n\nexport GITHUB_TOKEN=${ENV_SECRETS[2]} before you push the image. The deploy key is in ${ENV_SECRETS[3]}/.ssh/deploy_key.\n`,
};

export const REVIEWED_BY: PackProvenance = { reviewedBy: 'ada@example.test', reviewedAt: '2026-12-18T00:00:00.000Z' };

const mediaTypeOf = (path: string): string => (path.endsWith('.md') ? 'text/markdown' : 'text/plain');

/** A folder of text files as a review source; each file's revision is its content hash. */
export function folderSource(files: Record<string, string>, rootId: string): DirectorySource {
  return {
    rootId,
    title: rootId,
    async *list() {
      for (const [path, text] of Object.entries(files)) yield { path, hash: hashText(text), size: text.length };
    },
    async read(path) {
      return { id: path, tenantId: 'acceptance', title: path, content: { kind: 'text', text: files[path] ?? '', mediaType: mediaTypeOf(path) } };
    },
  };
}

/** THE IDE export: review the folder (deterministic, no model), make its pack, serialize it — the `.bfpack` archive's bytes. */
export async function exportPack(files: Record<string, string>, rootId: string, name: string, now = '2026-12-18T00:00:00.000Z'): Promise<Uint8Array> {
  let snapshot: string | undefined;
  const store = localSnapshotStore({ read: async () => snapshot, write: async (s) => { snapshot = s; } });
  const manifest = new InMemoryIngestManifest();
  await runKnowledgeReview({ source: folderSource(files, rootId), store, manifest });
  const extracted = await (store as LocalSnapshotStore).extractedEntries();
  const pack = await packFromStore({ name, rootId, title: name, store, manifest, extracted, provenance: REVIEWED_BY, now: () => now });
  return new TextEncoder().encode(`${serializePack(pack)}\n`);
}

/** The import side of the archive: its bytes parsed and admitted, as the workspace that installs it reads them. */
export const importPack = (bytes: Uint8Array): PortableKnowledgePack => installablePack(parsePack(new TextDecoder().decode(bytes)));

export interface Platform {
  world: World;
  scopes: Map<string, KnowledgeScope>;
  /** Who the routes see acting (a person and their tenant role); change it to act as someone else. */
  actor: { userId: string; role: string };
  /** THE knowledge client, bound to the routes in-process: the IDE pushes through it and the browser reads through it. */
  client: KnowledgeClient;
}

/** The project's knowledge store over the world, with the scope rows and the fact sources the real store keeps. */
function platformStore(w: World, scopes: Map<string, KnowledgeScope>): KnowledgeStorePort {
  const sourceOf = (key: string): string | undefined => (w.facts.get(key) as { source?: string } | undefined)?.source;
  return {
    ...fakeStore(w),
    scopes: async () => [...scopes.values()],
    scope: async (rootId) => scopes.get(rootId) ?? null,
    upsertScope: async (scope) => { scopes.set(scope.rootId, { ...(scopes.get(scope.rootId) ?? {}), ...scope } as KnowledgeScope); },
    deleteScope: async (rootId) => scopes.delete(rootId),
    factSources: async (keys) => new Map(keys.flatMap((k) => { const s = sourceOf(k); return s === undefined ? [] : [[k, s] as const]; })),
    deleteFactsBySource: async (source) => {
      const keys = [...w.facts.keys()].filter((k) => sourceOf(k) === source);
      let relations = 0;
      for (const k of keys) {
        w.facts.delete(k);
        for (const [id, r] of [...w.relations]) if (r.from === `fact:${k}` || r.to === `fact:${k}`) { w.relations.delete(id); relations += 1; }
      }
      return { keys, relations };
    },
    deleteRelationsUnder: async (rootId) => {
      let n = 0;
      for (const [id, r] of [...w.relations]) if (r.from.startsWith(`src:${rootId}::`) || r.to.startsWith(`src:${rootId}::`)) { w.relations.delete(id); n += 1; }
      return n;
    },
  };
}

/** The extracted cache as the graph reads it: each live source's own entry from its stored body (as `knowledgeBlobs.rootExtracted`). */
function platformExtracted(w: World): ExtractedCachePort {
  const bodies = fakeExtracted(w);
  return {
    ...bodies,
    async rootExtracted(rootId) {
      const out: Extracted[] = [];
      for (const s of await fakeSync(w).sources(rootId)) {
        const hit = (await bodies.get(s.hash))?.find((e) => e.sourceRef === srcRef(rootId, s.path));
        if (hit) out.push(hit);
      }
      return out;
    },
    async deleteRootSources(rootId) {
      const n = (w.sources.get(rootId)?.size ?? 0) + (w.legacySources.get(rootId)?.size ?? 0);
      w.sources.delete(rootId);
      w.legacySources.delete(rootId);
      return n;
    },
  };
}

/** Projects are numbered apart, so the in-isolate graph and index caches of one test never answer another's. */
let nextProject = 7000;

export function createPlatform(): Platform {
  const w = newWorld();
  held.facts = w.facts as never;
  const scopes = new Map<string, KnowledgeScope>();
  const tenantId = 1;
  const projectId = nextProject++;
  const store = platformStore(w, scopes);
  const extracted = platformExtracted(w);
  let version = 0;
  const graph: KnowledgeGraphDeps = {
    cacheEnv: undefined as never, tenantId, projectId, store, extracted,
    analysis: { put: async () => undefined, clear: async () => undefined, latest: async () => null },
    repo: { linked: async () => null },
    // Every read sees the latest rows: the real token moves on every write, which the mocked bump does not.
    version: async () => `t${++version}`,
  };
  const tx = atomically(w);
  // ONE transaction over the world AND the scope rows: a refused pack restores both.
  const withScopes: NonNullable<ApplyDeps['atomically']> = (work) => tx(async (unit) => {
    const saved = new Map(scopes);
    try {
      return await work({ ...unit, store });
    } catch (error) {
      scopes.clear();
      for (const [k, v] of saved) scopes.set(k, v);
      throw error;
    }
  });
  const ports: KnowledgePorts & Pick<ApplyDeps, 'atomically'> = {
    env: {} as never, db: {} as never, tenantId, projectId, store, extracted, graph,
    index: r2KnowledgeIndexPort({} as never), sync: fakeSync(w), ledger: fakeLedger(w), atomically: withScopes,
    history: () => { throw new Error('world history is not part of pack portability'); },
  };
  held.ports = ports;
  const actor = { userId: 'u-dev', role: TenantRole.DEVELOPER as string };
  const door: FrontDoor = {
    agentHost: false,
    auth: async (c, next) => { c.set('tenantId', tenantId); c.set('userId', actor.userId as never); c.set('role', actor.role as never); await next(); },
  };
  const app = createProjectKnowledgeRoutes({} as never, door);
  const client = createKnowledgeClient({ projectId, basePath: 'http://platform.test', fetch: async (url, init) => app.request(url, init) });
  return { world: w, scopes, actor, client };
}

/**
 * THE install of an admitted pack into the project, as the editor's "Upload Knowledge Pack" runs it (`packUpload.ts`):
 * a pack already installed is REPLACED (removed, then pushed), and the push is the shared `pushPortablePack`.
 */
export async function installPack(platform: Platform, pack: PortableKnowledgePack): Promise<Awaited<ReturnType<typeof pushPortablePack>>> {
  if ((await platform.client.scopes()).some((s) => s.rootId === pack.rootId)) await platform.client.deleteRoot(pack.rootId);
  return pushPortablePack({ pack, client: platform.client, signal: new AbortController().signal, sleep: async () => undefined });
}

/**
 * The BFKP frame a pack's own sources make (full bodies, its scope) — for the refusals that must be proven at the server, past
 * the IDE's own admission (a client that skipped it, or a frame damaged in transit). `over` replaces any field.
 */
export function bfkpOf(pack: PortableKnowledgePack, over: Partial<Pack> = {}): Promise<Uint8Array> {
  const root = pack.rootId;
  const files: PackFileRow[] = [];
  const extracted: NonNullable<Pack['extracted']> = [];
  for (const [hash, list] of Object.entries(pack.snapshot.extracted)) {
    const entries = list.filter((e) => sourcePathOf(e.sourceRef, root) !== undefined);
    for (const e of entries) files.push({ path: sourcePathOf(e.sourceRef, root)!, hash, bytes: 1 });
    if (entries.length > 0) extracted.push({ kind: 'full', hash, entries });
  }
  const scope = pack.snapshot.scopes.find((s) => s.rootId === root);
  return encodePack({ rootId: root, baseGeneration: 0, files, extracted, ...(scope ? { scope } : {}), targetDigest: ZERO_DIGEST, ...over });
}

/** The browser's recall of the project's packs: THE platform pack seam over the knowledge client (what an Evermind's turn reads). */
export function browserRecall(platform: Platform, query: string, k = 8): Promise<Recall> {
  return withPacks(undefined, platformPackRegistry(platform.client), platformPackRetrieval(platform.client)).recall(query, { k });
}

/** The IDE's own recall of an installed pack: its graph indexed by the host index registry, read through THE pack seam. */
export async function ideRecall(pack: PortableKnowledgePack, query: string, k = 8): Promise<Recall> {
  const host = createKnowledgeIndexRegistry({ workspaceRoots: () => [], rootIdOf: (r) => r, idle: () => undefined });
  const graph = await packGraph(pack);
  if (graph) await host.get(pack.rootId).upsertFromGraph(graph);
  const entry = { name: pack.name, rootId: pack.rootId, title: pack.title, loadedAt: pack.createdAt };
  return withPacks(undefined, { list: async () => [entry] }, packRetrievalPort({ indexOf: (rootId) => host.get(rootId) })).recall(query, { k });
}
