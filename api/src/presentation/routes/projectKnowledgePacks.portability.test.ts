/**
 * MEM-13 acceptance — knowledge portability between environments: a pack the IDE exports is imported where the browser
 * reads it (the project's platform, through THE knowledge client and THE platform pack seam), preserving its ids, its
 * revisions, its source links and what a question retrieves; an incompatible format, a bad checksum or an undeclared
 * destination scope fails before any imported record is published; host credentials and filesystem paths never enter the
 * archive.
 */
import './knowledgePackPlatform.mocks.test-util';
import { beforeEach, describe, expect, it } from 'vitest';
import { packRootIdFor, sourcePathOf, type PortableKnowledgePack } from '@builderforce/agent-tools/knowledge';
import type { RecalledHit } from '@builderforce/agent-tools/knowledge-index';
import { srcRef } from '@seanhogg/builderforce-memory/knowledge';
import { fakeSync } from '../../application/knowledge/sync/syncFakes.test-util';
import { held } from './knowledgePackPlatform.holder.test-util';
import {
  bfkpOf, browserRecall, createPlatform, ENV_SECRETS, ENVIRONMENT_FILES, exportPack, ideRecall, importPack, installPack, PROJECT_FILES,
  type Platform,
} from './knowledgePackPlatform.test-util';

/** A pack root id the IDE gives an exported pack, so the archive's ids are the ids the platform keeps. */
const ROOT = packRootIdFor('Atlas handbook');
const FILES = { ...PROJECT_FILES, ...ENVIRONMENT_FILES };

const fileOf = (hit: RecalledHit, root: string): string | undefined => sourcePathOf(hit.id, root)?.split('#')[0];
const sourceHits = (hits: readonly RecalledHit[], root: string): RecalledHit[] => hits.filter((h) => fileOf(h, root) !== undefined);

let p: Platform;
beforeEach(() => { p = createPlatform(); });

async function exported(): Promise<{ bytes: Uint8Array; pack: PortableKnowledgePack }> {
  const bytes = await exportPack(FILES, ROOT, 'Atlas handbook');
  return { bytes, pack: importPack(bytes) };
}

/** Nothing of an imported pack is published: no root, no object, no scope, no fact, no index row, no source. */
function expectNothingPublished(): void {
  expect(p.world.roots.size).toBe(0);
  expect(p.world.puts).toEqual([]);
  expect(p.scopes.size).toBe(0);
  expect(held.facts?.size ?? 0).toBe(0);
  expect(p.world.index.size).toBe(0);
  expect(p.world.sources.size).toBe(0);
}

describe('MEM-13: an IDE export is imported in the browser with its ids, revisions, links and retrieval', () => {
  it('keeps the pack\'s ids, revisions and source links, and answers questions as the IDE does', async () => {
    const { pack } = await exported();
    expect(pack.rootId).toBe(ROOT); // importing never re-keys an exported pack

    const { state } = await installPack(p, pack);
    expect(state.paused).toBeUndefined();
    expect(state.failed).toEqual([]);

    // Revisions: every source the archive carries is held at the hash it was reviewed at, under the same path.
    const archived = new Map<string, string>();
    for (const [hash, list] of Object.entries(pack.snapshot.extracted)) {
      for (const e of list) { const path = sourcePathOf(e.sourceRef, ROOT); if (path !== undefined) archived.set(path, hash); }
    }
    const platform = new Map((await fakeSync(p.world).sources(ROOT)).map((s) => [s.path, s.hash]));
    expect(platform).toEqual(archived);

    // The browser lists the pack under its own id, with the scope's revision.
    const scope = (await p.client.scopes()).find((s) => s.rootId === ROOT);
    expect(scope?.kind).toBe('pack');
    expect(scope?.lastDigest).toBe(pack.snapshot.scopes.find((s) => s.rootId === ROOT)?.lastDigest);

    // Retrieval: the same question finds the same source in the IDE and in the browser, by the same id.
    for (const [question, expected] of [['refunds finance lead', 'docs/billing.md'], ['telemetry fleet year', 'README.md'], ['gateway edge proxy', 'DEPLOY.md']] as const) {
      const ide = sourceHits((await ideRecall(pack, question, 10)).hits, ROOT);
      const browser = sourceHits((await browserRecall(p, question, 10)).hits, ROOT);
      expect(ide.length, `IDE recalls "${question}"`).toBeGreaterThan(0);
      expect(browser.length, `browser recalls "${question}"`).toBeGreaterThan(0);
      expect(fileOf(browser[0]!, ROOT)).toBe(expected);
      expect(fileOf(browser[0]!, ROOT)).toBe(fileOf(ide[0]!, ROOT));
      // Source links: every browser hit is a link into a file the archive carried.
      for (const hit of browser) expect(archived.has(fileOf(hit, ROOT)!)).toBe(true);
      // Ids: the browser's hits are ids the IDE's own pack holds.
      const ideIds = new Set(ide.map((h) => h.id));
      expect(ideIds.has(browser[0]!.id)).toBe(true);
    }
  });

  it('keeps host credentials and filesystem paths out of the archive', async () => {
    const { bytes } = await exported();
    const archive = new TextDecoder().decode(bytes);
    for (const secret of ENV_SECRETS) expect(archive).not.toContain(secret);
    expect(archive).not.toContain(process.cwd());
    expect(archive).not.toContain(process.cwd().replace(/\\/g, '/'));
    // Every source the archive names is a root-relative path of the pack's own root.
    const pack = importPack(bytes);
    for (const list of Object.values(pack.snapshot.extracted)) {
      for (const e of list) expect(Object.keys(FILES)).toContain(sourcePathOf(e.sourceRef, ROOT));
    }
  });
});

describe('MEM-13: a refused import publishes nothing', () => {
  it('regression: an archive of an incompatible format is refused on import, before any request', async () => {
    const { bytes } = await exported();
    const json = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    json.version = 2;
    expect(() => importPack(new TextEncoder().encode(JSON.stringify(json)))).toThrow(/unsupported version/);
    expectNothingPublished();
  });

  it('regression: a pack frame of an incompatible format version is 422 and nothing is published', async () => {
    const { pack } = await exported();
    const bytes = await bfkpOf(pack);
    bytes[4] = 2; // the frame's format version, right after the BFKP magic
    await expect(p.client.sync(ROOT, { bytes })).rejects.toMatchObject({ status: 422 });
    expectNothingPublished();
  });

  it('regression: a pack frame with a bad checksum is 422 bad_pack and nothing is published', async () => {
    const { pack } = await exported();
    const bytes = await bfkpOf(pack);
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 0xff; // the CRC-32 trailer
    await expect(p.client.sync(ROOT, { bytes })).rejects.toMatchObject({ status: 422, code: 'bad_pack' });
    expectNothingPublished();
  });

  it('regression: a pack whose scope is declared for another root is 422 undeclared_scope and nothing is published', async () => {
    const { pack } = await exported();
    const scope = pack.snapshot.scopes.find((s) => s.rootId === ROOT)!;
    const bytes = await bfkpOf(pack, { scope: { ...scope, rootId: 'ws:victim' } });
    await expect(p.client.sync(ROOT, { bytes })).rejects.toMatchObject({ status: 422, code: 'undeclared_scope' });
    expectNothingPublished();
  });

  it('regression: a pack carrying a source of an undeclared root is 422 undeclared_scope and nothing is published', async () => {
    const { pack } = await exported();
    const [hash, list] = Object.entries(pack.snapshot.extracted)[0]!;
    const entry = { ...list[0]!, sourceRef: srcRef('ws:victim', 'README.md') };
    const bytes = await bfkpOf(pack, { files: [{ path: 'README.md', hash, bytes: 1 }], extracted: [{ kind: 'full', hash, entries: [entry] }] });
    await expect(p.client.sync(ROOT, { bytes })).rejects.toMatchObject({ status: 422, code: 'undeclared_scope' });
    expectNothingPublished();
  });
});
