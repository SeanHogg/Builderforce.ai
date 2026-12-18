/**
 * MEM-04 acceptance — project and environment knowledge packs, end to end over the REAL knowledge routes:
 *
 *   - a pack is made from a project fixture and from an environment fixture (THE IDE export), installed in a project the
 *     person may write to (THE install: admission → replace → push), and each source is recalled there with its provenance;
 *   - a repeated install updates the pack's version without duplicating a source;
 *   - an incompatible manifest, a path that leaves the root and an unauthorized source each fail validation, and the active
 *     pack stays installed and recallable.
 */
import './knowledgePackPlatform.mocks.test-util';
import { beforeEach, describe, expect, it } from 'vitest';
import { PackAdmissionError, sourcePathOf, type PortableKnowledgePack } from '@builderforce/agent-tools/knowledge';
import { hashText } from '@seanhogg/builderforce-memory/ingest';
import { TenantRole } from '../../domain/shared/types';
import { fakeSync } from '../../application/knowledge/sync/syncFakes.test-util';
import { held } from './knowledgePackPlatform.holder.test-util';
import {
  bfkpOf, browserRecall, createPlatform, ENV_SECRETS, ENVIRONMENT_FILES, exportPack, importPack, installPack, PROJECT_FILES, REVIEWED_BY,
  type Platform,
} from './knowledgePackPlatform.test-util';

const PROJECT_ROOT = 'ws:atlas-project';
const ENV_ROOT = 'ws:atlas-environment';

const fileOf = (id: string, root: string): string | undefined => sourcePathOf(id, root)?.split('#')[0];
const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

let p: Platform;
beforeEach(() => { p = createPlatform(); });

/** Exports, imports and installs a fixture folder; the install must finish with nothing failed or paused. */
async function installed(files: Record<string, string>, root: string, name: string, now?: string): Promise<PortableKnowledgePack> {
  const pack = importPack(await exportPack(files, root, name, now));
  const { state } = await installPack(p, pack);
  expect(state.paused).toBeUndefined();
  expect(state.failed).toEqual([]);
  return pack;
}

/** Every fixture file is recalled from the platform under the installed root. */
async function expectRecalled(pack: PortableKnowledgePack, files: Record<string, string>): Promise<void> {
  for (const path of Object.keys(files)) {
    const recall = await browserRecall(p, path, 20);
    expect(recall.hits.some((h) => fileOf(h.id, pack.rootId) === path), `${path} recalled`).toBe(true);
  }
}

const sourcesOf = (root: string) => fakeSync(p.world).sources(root);
const scopeOf = async (root: string) => (await p.client.scopes()).find((s) => s.rootId === root);

describe('MEM-04: create, install and recall project and environment packs', () => {
  it('installs a project pack and an environment pack and recalls each source with its provenance', async () => {
    const project = await installed(PROJECT_FILES, PROJECT_ROOT, 'Atlas project');
    const environment = await installed(ENVIRONMENT_FILES, ENV_ROOT, 'Atlas environment');

    // Both roots are uploaded packs, listed once each, carrying who uploaded them. The archive's review provenance
    // (`reviewedBy`, OD-3) rides the pack's scope, but the BFKP SCOPE section does not encode it yet, so the platform
    // records only the uploader: an open gap in the memory pack format, not asserted here.
    const scopes = await p.client.scopes();
    for (const pack of [project, environment]) {
      expect(pack.provenance).toMatchObject({ reviewedBy: REVIEWED_BY.reviewedBy });
      const listed = scopes.filter((s) => s.rootId === pack.rootId);
      expect(listed).toHaveLength(1);
      expect(listed[0]!.kind).toBe('pack');
      expect(listed[0]!.provenance).toMatchObject({ uploadedBy: 'u-dev' });
    }

    await expectRecalled(project, PROJECT_FILES);
    await expectRecalled(environment, ENVIRONMENT_FILES);

    // Each source is held at the revision it was reviewed at: the provenance of every recalled card.
    for (const [pack, files] of [[project, PROJECT_FILES], [environment, ENVIRONMENT_FILES]] as const) {
      const revisions = new Map((await sourcesOf(pack.rootId)).map((s) => [s.path, s.hash]));
      expect([...revisions.keys()].sort()).toEqual(Object.keys(files).sort());
      for (const [path, body] of Object.entries(files)) expect(revisions.get(path)).toBe(hashText(body));
    }
  });

  it('keeps the environment\'s credentials out of the archive and out of what the platform stores', async () => {
    const bytes = await exportPack(ENVIRONMENT_FILES, ENV_ROOT, 'Atlas environment');
    const archive = text(bytes);
    for (const secret of ENV_SECRETS) expect(archive).not.toContain(secret);
    // No host filesystem path rides in the archive either: every source is root-relative.
    expect(archive).not.toContain(process.cwd().replace(/\\/g, '/'));
    expect(archive).not.toContain(process.cwd());

    const pack = importPack(bytes);
    await installPack(p, pack);
    const stored = JSON.stringify([[...(held.facts?.values() ?? [])], await p.client.graph(pack.rootId), await browserRecall(p, 'credentials token password', 20)]);
    for (const secret of ENV_SECRETS) expect(stored).not.toContain(secret);
  });

  it('regression: a repeated install updates the pack\'s version without duplicating a source', async () => {
    const first = await installed(PROJECT_FILES, PROJECT_ROOT, 'Atlas project');
    const before = await scopeOf(first.rootId);

    const edited = { ...PROJECT_FILES, 'docs/billing.md': `${PROJECT_FILES['docs/billing.md']}\n## Disputes\n\nDisputes go to the payments team.\n` };
    const second = await installed(edited, PROJECT_ROOT, 'Atlas project', '2026-12-19T00:00:00.000Z');
    expect(second.rootId).toBe(first.rootId); // the same pack, not a second one

    const sources = await sourcesOf(first.rootId);
    expect(sources).toHaveLength(Object.keys(edited).length);
    expect(sources.find((s) => s.path === 'docs/billing.md')?.hash).toBe(hashText(edited['docs/billing.md']!));
    const after = await scopeOf(first.rootId);
    expect(after?.lastDigest).toBeDefined();
    expect(after?.lastDigest).not.toBe(before?.lastDigest);
    expect((await p.client.scopes()).filter((s) => s.rootId === first.rootId)).toHaveLength(1);
    await expectRecalled(second, edited);
  });
});

describe('MEM-04: a refused pack leaves the active pack usable', () => {
  /** The active pack and its scope as installed; each refusal below must leave both exactly so. */
  async function active(): Promise<{ pack: PortableKnowledgePack; digest: string | undefined; puts: number }> {
    const pack = await installed(PROJECT_FILES, PROJECT_ROOT, 'Atlas project');
    return { pack, digest: (await scopeOf(pack.rootId))?.lastDigest, puts: p.world.puts.length };
  }

  async function expectStillActive(a: { pack: PortableKnowledgePack; digest: string | undefined }): Promise<void> {
    expect((await scopeOf(a.pack.rootId))?.lastDigest).toBe(a.digest);
    expect((await sourcesOf(a.pack.rootId)).map((s) => s.path).sort()).toEqual(Object.keys(PROJECT_FILES).sort());
    await expectRecalled(a.pack, PROJECT_FILES);
  }

  /** The archive of the project fixture, with `edit` applied to its parsed JSON. */
  async function archiveWith(edit: (json: Record<string, unknown>) => void): Promise<Uint8Array> {
    const json = JSON.parse(text(await exportPack(PROJECT_FILES, PROJECT_ROOT, 'Atlas project'))) as Record<string, unknown>;
    edit(json);
    return new TextEncoder().encode(JSON.stringify(json));
  }

  it('regression: an archive of an incompatible manifest version is refused before anything is replaced', async () => {
    const a = await active();
    const bytes = await archiveWith((json) => { json.version = 2; });
    expect(() => importPack(bytes)).toThrow(/unsupported version/);
    await expectStillActive(a);
  });

  it('regression: an archive whose source path leaves the root is refused by admission before anything is replaced', async () => {
    const a = await active();
    const bytes = await archiveWith((json) => {
      const snapshot = json.snapshot as { extracted: Record<string, Array<{ sourceRef: string }>> };
      const first = Object.values(snapshot.extracted)[0]![0]!;
      first.sourceRef = `src:${PROJECT_ROOT}::../../etc/passwd`;
    });
    expect(() => importPack(bytes)).toThrow(PackAdmissionError);
    await expectStillActive(a);
  });

  it('regression: a pack sent past the IDE\'s admission with a path outside the root is 422 bad_pack and nothing is written', async () => {
    const a = await active();
    const { generation } = await p.client.syncGeneration(a.pack.rootId);
    const hash = Object.keys(a.pack.snapshot.extracted)[0]!;
    const bytes = await bfkpOf(a.pack, { baseGeneration: generation, files: [{ path: '../../etc/passwd', hash, bytes: 1 }] });
    await expect(p.client.sync(a.pack.rootId, { bytes })).rejects.toMatchObject({ status: 422, code: 'bad_pack' });
    expect(p.world.puts).toHaveLength(a.puts);
    await expectStillActive(a);
  });

  it('regression: a person who may not write packs can neither replace the active pack nor install a new one', async () => {
    const a = await active();
    p.actor.userId = 'u-viewer';
    p.actor.role = TenantRole.VIEWER;

    const replacement = importPack(await exportPack({ 'README.md': '# Atlas\n\nReplaced.\n' }, PROJECT_ROOT, 'Atlas project'));
    await expect(installPack(p, replacement)).rejects.toMatchObject({ status: 403 });

    const environment = importPack(await exportPack(ENVIRONMENT_FILES, ENV_ROOT, 'Atlas environment'));
    const { state } = await installPack(p, environment);
    expect(state.paused).toBe('auth');
    expect(state.pausedStatus).toBe(403);
    expect(await scopeOf(environment.rootId)).toBeUndefined();
    expect(await sourcesOf(environment.rootId)).toEqual([]);

    await expectStillActive(a);
  });
});
