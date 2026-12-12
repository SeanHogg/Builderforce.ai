import { describe, expect, it, vi } from 'vitest';
import { enComposerTranslate } from '@/lib/brain/composerCommands/enComposerTranslate.test-util';
import { webManifestText } from '@/lib/brain/composerCommands/webWorkspaceCommandText';
import { fakeWorkspaceStore } from './fakeWorkspaceStore.test-util';
import { createManifestPreview, MANIFEST_PREVIEW_CHARS, workspaceManifestExecutor } from './workspaceManifest';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));

const text = webManifestText(enComposerTranslate);
const CANONICAL = '.builderforce/builderforce.json';
const app = { 'package.json': JSON.stringify({ name: 'app', scripts: { dev: 'vite' }, devDependencies: { vite: '^5.0.0' } }), 'index.html': '<html></html>' };

const run = (files: Record<string, string>, args: Record<string, string>, approve = true, offerLaunch = false) => {
  const { store, files: held } = fakeWorkspaceStore(files);
  const confirm = vi.fn(async () => approve);
  const reply = workspaceManifestExecutor({ store, name: 'My app', confirm, text, offerLaunch, report: vi.fn() })(args);
  return { reply, held, confirm };
};

describe('createManifestPreview', () => {
  it('quotes the shown proposal above the approval question, once', async () => {
    const preview = createManifestPreview();
    const base = vi.fn(async () => true);
    await preview.show('{"a":1}', 'Detected manifest');
    await preview.confirm(base)('Write it?', 'Write');
    expect(base).toHaveBeenCalledWith('Detected manifest\n\n{"a":1}\n\nWrite it?', 'Write');
    await preview.confirm(base)('Write it?', 'Write');
    expect(base).toHaveBeenLastCalledWith('Write it?', 'Write');
  });

  it('cuts a very long proposal in the approval', async () => {
    const preview = createManifestPreview();
    const base = vi.fn(async () => true);
    await preview.show('x'.repeat(MANIFEST_PREVIEW_CHARS + 50), 'T');
    await preview.confirm(base)('Q', 'A');
    const [message] = base.mock.calls[0] as unknown as [string];
    expect(message.length).toBeLessThan(MANIFEST_PREVIEW_CHARS + 20);
    expect(message).toContain('…');
  });
});

describe('workspaceManifestExecutor', () => {
  it('/manifest init detects the app, shows the manifest in the approval and writes it at the canonical path', async () => {
    const { reply, held, confirm } = run(app, { action: 'init' });
    const result = await reply;
    expect(confirm).toHaveBeenCalledTimes(1);
    expect((confirm.mock.calls[0] as unknown as [string])[0]).toContain(text.manifestPreviewTitle);
    expect(held.has(CANONICAL)).toBe(true);
    expect(JSON.parse(held.get(CANONICAL)!)).toBeTypeOf('object');
    expect(result).toMatchObject({ kind: 'text', tone: 'info' });
  });

  it('/manifest init writes nothing when the person declines', async () => {
    const { reply, held } = run(app, { action: 'init' }, false);
    expect(await reply).toEqual({ kind: 'text', tone: 'info', lines: [text.manifestDeclined] });
    expect(held.has(CANONICAL)).toBe(false);
  });

  it('regression: /manifest init offers /launch only where the web /launch is registered', async () => {
    const without = await run(app, { action: 'init' }).reply;
    expect(without).not.toHaveProperty('actions');
    const withLaunch = await run(app, { action: 'init' }, true, true).reply;
    expect(withLaunch).toMatchObject({ actions: [{ command: '/launch' }] });
  });

  it('/manifest init on a folder whose manifest is at the root says to move it first', async () => {
    const { reply, held } = run({ ...app, 'builderforce.json': '{}' }, { action: 'init' });
    expect(await reply).toMatchObject({ lines: [text.manifestInitMoveFirst('builderforce.json', CANONICAL)] });
    expect(held.has(CANONICAL)).toBe(false);
  });

  it('/manifest move moves a root manifest into .builderforce/ and never overwrites', async () => {
    const root = JSON.stringify({ version: 1, services: {} });
    const moved = run({ 'builderforce.json': root }, { action: 'move' });
    expect(await moved.reply).toMatchObject({ lines: [text.manifestMoved('builderforce.json', CANONICAL)] });
    expect(moved.held.has('builderforce.json')).toBe(false);
    expect(moved.held.get(CANONICAL)).toBe(root);

    const clash = run({ 'builderforce.json': '{"version":1}', [CANONICAL]: '{"version":1,"name":"kept"}' }, { action: 'move' });
    expect(await clash.reply).toMatchObject({ tone: 'error' });
    expect(clash.held.get(CANONICAL)).toBe('{"version":1,"name":"kept"}');
  });

  it('regression: /manifest no longer reports unavailable on the web: with a workspace it answers about the folder', async () => {
    const { reply } = run({}, { action: 'move' });
    expect(await reply).toMatchObject({ lines: [text.manifestMoveNone('My app', ['builderforce.json', 'bfwc.app.json'])] });
  });
});
