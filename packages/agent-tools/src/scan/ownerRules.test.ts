import { expect, it } from 'vitest';
import { scanTexts } from './engine.js';
import { scanWorkspace, type ScanSource } from './tool.js';
import { runScanAction } from '../prefetch/scan.js';

const texts = new Map([
  ['api/src/schema.ts', "export const widgets = pgTable('widgets', {\n id: integer('id'),\n size: integer('size'),\n});"],
  ['api/migrations/0001.sql', 'CREATE TABLE widgets (id integer);'],
  ['frontend/src/i18n/messages/en.json', '{"menu":{"open":"Open"}}'],
  ['frontend/src/Link.tsx', "const t = useTranslations('menu');\nt('open'); t('close');"],
  ['api/src/room.ts', 'class Room extends DurableObject { connect() { socket.accept(); } }'],
  ['frontend/src/app/page.tsx', "export const runtime = 'edge'"],
]);
const repo = {
  listFiles: async () => ({ ok: true, paths: [...texts.keys()] }),
  readFile: async (file: string) => ({ ok: true, content: texts.get(file) }),
} as unknown as ScanSource;

it.each([
  ['check:i18n-keys', 'frontend/src/Link.tsx', 'menu.close'],
  ['check:tenant-column', 'api/src/schema.ts', 'widgets'],
  ['check:schema', 'api/src/schema.ts', 'widgets.size'],
  ['check:edge-runtime', 'frontend/src/app/page.tsx', 'edge'],
  ['check:do-accept', 'api/src/room.ts', 'acceptWebSocket'],
])('reports the same %s site from a snapshot and a scoped agent action', async (id, path, message) => {
  const rows = await scanTexts(texts, 'repo', [id]);
  expect(rows).toMatchObject([{ file: path, ruleId: id, message: expect.stringContaining(message) }]);
  const report = await runScanAction({ paths: [path], rules: [id] }, repo, new AbortController().signal);
  expect(report.data).toMatchObject({ ok: true, findings: rows });
});

it('refuses incomplete schema checks', async () => {
  const report = await scanWorkspace({ rules: ['check:schema'] }, { ...repo, listFiles: async () => ({ ok: true, paths: ['api/src/schema.ts'] }) });
  expect(report.isError).toBe(true);
});

it('distinguishes browser tooling, bounded reads and Docker package cleanup from actionable findings', async () => {
  const sources = new Map([
    ['src/browser/driver.ts', "import fs from 'node:fs';"],
    ['src/browser/panel.client.ts', "import fs from 'node:fs';"],
    ['src/query.ts', "db.select().from(t).where(inArray(t.id, ids));\ndb.select().from(t);"],
    ['ops/Dockerfile', 'RUN apt-get update && rm -rf /var/lib/apt/lists/*\nRUN rm -rf /var/lib/apt/lists/* /data'],
    ['src/request.ts', 'async function send() { await request().then(check); return work().then(done); }'],
    ['scripts/run.ts', 'process.exit(1); fs.readFileSync(file);'],
  ]);
  const rows = await scanTexts(sources, 'repo', ['node-only-import', 'unbounded-query', 'rm-rf', 'floating-promise', 'sync-io', 'process-exit']);
  expect(rows.map(f => f.file + '#' + f.line).sort()).toEqual(['ops/Dockerfile#2', 'src/browser/panel.client.ts#1', 'src/query.ts#2']);
});

it('keeps schema dependencies outside the path filter for independent rules', async () => {
  const report = await scanWorkspace({ paths: ['api/src/schema.ts'], rules: ['check:schema', 'check:do-accept'] }, repo);
  expect(report.data).toMatchObject({ ok: true, findings: [{ ruleId: 'check:schema' }] });
});

it('keeps credential hashes and fixture credentials visible while ignoring lookup keys', async () => {
  const reports = await scanTexts(new Map([
    ['src/key.ts', [
      'const cacheKey = createHash("sha1").update(path);',
      'const cacheKey = createHash("sha1").update(password);',
      'return createHash("sha1").update(`blob ${bytes.length}\\0`).update(bytes);',
    ].join('\n')],
    ['fixtures/input.ts', 'const value = "ghp_' + 'aB12'.repeat(9) + '"'],
  ]), 'product', ['sast.weak-hash', 'secret.github-token']);
  expect(reports.map(f => f.ruleId + '#' + f.line)).toEqual(['sast.weak-hash#2', 'secret.github-token#1']);
  expect(reports[1]?.snippet).not.toContain('aB12');
});

it('applies local checks to files also read for schema analysis', async () => {
  const report = await scanWorkspace({ paths: ['api/src'], rules: ['check:schema', 'check:do-accept'] }, repo);
  expect(report.data).toMatchObject({ ok: true, findings: [{ ruleId: 'check:schema' }, { ruleId: 'check:do-accept' }] });
});

it('keeps edit-hook rules and worker boundaries available in an agent snapshot', async () => {
  const sample = new Map([
    ['frontend/src/components/Foo.tsx', 'export const Foo = () => <table style={{ fontSize: "27px" }} />;'],
    ['api/src/sitesWorker.ts', "import './presentation/route.js';"],
    ['api/src/presentation/route.ts', 'export {};'],
  ]);
  const rows = await scanTexts(sample, 'repo', ['check:sites-worker-graph', 'check:design-scale', 'check:collection-surfaces']);
  expect(rows.map(r => r.ruleId).sort()).toEqual(['check:collection-surfaces', 'check:design-scale', 'check:sites-worker-graph']);
  expect(rows.every(row => !('key' in row))).toBe(true);
});
