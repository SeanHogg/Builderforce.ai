// @vitest-environment jsdom
/** The surface of a 3D model that is a file shows that file; one built from parts keeps its editor. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import en from '@/i18n/messages/en.json';
import { readCanvasMediaBytes } from '@/lib/canvasMediaStore';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@builderforce/stage3d/stage', async (importOriginal) => ({
  ...await importOriginal<typeof import('@builderforce/stage3d/stage')>(),
  useStageTokens: () => ({ bg: '#111', grid: '#222', gridSection: '#333', envelope: '#444', accent: '#555' }),
}));
const seen = vi.hoisted(() => ({ read: null as unknown, asked: [] as unknown[] }));
vi.mock('@builderforce/stage3d', async (importOriginal) => ({
  ...await importOriginal<typeof import('@builderforce/stage3d')>(),
  useUploadedModel: (...args: unknown[]) => { seen.asked.push(args); return seen.read; },
  uploadedModelRenderer: () => () => <i data-testid="drawn" />,
  ModelOrbitView: ({ children }: { children: React.ReactNode }) => <div data-testid="orbit">{children}</div>,
}));
vi.mock('./CanvasFullscreenAction', () => ({ CanvasFullscreenAction: () => null }));
vi.mock('./CanvasObjectSurface', () => ({ CanvasObjectSurface: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('./model3d/Model3dExportRow', () => ({ Model3dExportRow: () => null }));
vi.mock('./model3d/Model3dParts', () => ({ Model3dParts: () => <i data-testid="parts" /> }));
vi.mock('./model3d/Model3dViewport', () => ({ Model3dViewport: () => <i data-testid="editor" /> }));
vi.mock('./model3d/useModel3dEditor', () => ({
  useModel3dEditor: () => ({ state: { entities: [] }, editable: true, selection: [], setSelection: vi.fn(), actions: {}, exporter: { status: 'idle', run: vi.fn() }, approximated: false }),
}));

import { CanvasModel3dSurface } from './CanvasModel3dSurface';
// Loaded here, so that no test waits for the surface to load it.
import './model3d/Model3dFileView';

const dropped = { kind: 'model3d', title: 'Part', outputUrl: 'media:1', outputFormat: 'STL' };
const show = (data: object) => render(<CanvasModel3dSurface data={data as never} onExit={vi.fn()} onEdit={vi.fn()} />);

beforeEach(() => { seen.read = null; seen.asked.length = 0; });

describe('a 3D model that is a file, opened', () => {
  it('regression: is drawn from its file, with no parts to edit', async () => {
    seen.read = { model: { report: { size: [1, 2, 1] } } };
    show(dropped);
    expect((await screen.findByTestId('orbit')).contains(screen.getByTestId('drawn'))).toBe(true);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Part');
    expect(seen.asked).toContainEqual([readCanvasMediaBytes, { url: 'media:1', format: 'stl' }]);
    expect(screen.queryByTestId('editor')).toBeNull();
    expect(screen.queryByTestId('parts')).toBeNull();
  });

  it('says that it is loading', async () => {
    show(dropped);
    expect((await screen.findByRole('status')).textContent).toBe(en.agentWorldShell.modelLoading);
  });

  it.each<[string, unknown, string]>([
    ['the reason', { code: 'too-large', detail: { actual: 60 * 1024 * 1024, limit: 50 * 1024 * 1024 } }, 'This file is 60 MB. A model may be at most 50 MB.'],
    ['that it could not be shown, when there is no better reason', new Error('gone'), en.agentWorldShell.modelFailed],
  ])('says %s when its file cannot be shown', async (_case, error, words) => {
    seen.read = { model: null, error };
    show(dropped);
    expect((await screen.findByRole('alert')).textContent).toBe(words);
  });

  it('is edited in its parts when it was built from them', () => {
    show({ kind: 'model3d', title: 'Part' });
    expect(screen.getByTestId('editor')).toBeTruthy();
    expect(screen.getByTestId('parts')).toBeTruthy();
    expect(seen.asked).toEqual([]);
  });
});
