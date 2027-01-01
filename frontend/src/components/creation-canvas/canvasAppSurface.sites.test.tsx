// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { render, screen } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

// The workspace is lazy-loaded and covered by its own tests; here it is a marker that says which site it is and whether it is shown.
vi.mock('next/dynamic', () => ({
  default: () => function WorkspaceMarker(props: { app: { nodeId: string }; active: boolean }) {
    return <div data-testid={`workspace-${props.app.nodeId}`} data-active={props.active} />;
  },
}));

import { sessionApps } from '@/lib/canvasSessionApp';
import { seedLocalWorkspace } from '@/lib/workspace/localFileStore';
import type { CreationNodeData } from './types';
import { CanvasAppSurface } from './CanvasAppSurface';
import type { CanvasSessionAppActions } from './hooks/useCanvasSessionApp';
import { CanvasSessionProvider, type CanvasSessionFacts } from './chrome/canvasSessionContext';

const facts: CanvasSessionFacts = {
  sessionId: 'sites-test',
  persistence: 'local',
  role: 'owner' as CanvasSessionFacts['role'],
  lens: 'canvas',
  boardPath: '/create/sites-test',
  canEdit: true,
  notify: vi.fn(),
  requireAccount: vi.fn() as unknown as CanvasSessionFacts['requireAccount'],
};

function renderSurface(ui: ReactElement) {
  return render(ui, { wrapper: ({ children }: { children: ReactNode }) => <CanvasSessionProvider value={facts}>{children}</CanvasSessionProvider> });
}

const site = (id: string, key: string) => ({ id, data: { kind: 'build', title: id, modality: 'designer', localAppKey: key } as unknown as CreationNodeData });

function sessionOn(nodes: ReadonlyArray<{ id: string; data: CreationNodeData }>, primaryId: string): CanvasSessionAppActions {
  const apps = sessionApps(nodes as unknown as Parameters<typeof sessionApps>[0]);
  return {
    apps,
    app: apps.find((candidate) => candidate.nodeId === primaryId) ?? null,
    buildsRef: { current: [] },
    createApp: vi.fn(),
    provisionApp: vi.fn(),
    selectApp: vi.fn(),
    appWritten: vi.fn(),
    importCards: vi.fn().mockResolvedValue(undefined),
    startingNew: false,
    startNewApp: vi.fn(),
  };
}

describe('the app surface — each site is its own', () => {
  it('regression: only the opened site is mounted; the other stays collapsed (not mounted, so not running)', async () => {
    await seedLocalWorkspace('site-a-files', { 'index.html': '<h1>A</h1>' });
    await seedLocalWorkspace('site-b-files', { 'index.html': '<h1>B</h1>' });
    const nodes = [site('a', 'site-a-files'), site('b', 'site-b-files')];
    renderSurface(<CanvasAppSurface nodes={nodes} session={sessionOn(nodes, 'a')} persistence="local" sessionTitle="" />);
    expect(await screen.findByTestId('workspace-a')).toHaveAttribute('data-active', 'true');
    expect(screen.queryByTestId('workspace-b')).toBeNull();
  });

  it('regression: expanding a second site keeps the first mounted (and running) behind it', async () => {
    await seedLocalWorkspace('site-c-files', { 'index.html': '<h1>C</h1>' });
    await seedLocalWorkspace('site-d-files', { 'index.html': '<h1>D</h1>' });
    const nodes = [site('c', 'site-c-files'), site('d', 'site-d-files')];
    const { rerender } = renderSurface(<CanvasAppSurface nodes={nodes} session={sessionOn(nodes, 'c')} persistence="local" sessionTitle="" />);
    await screen.findByTestId('workspace-c');
    rerender(<CanvasAppSurface nodes={nodes} session={sessionOn(nodes, 'd')} persistence="local" sessionTitle="" />);
    expect(await screen.findByTestId('workspace-d')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('workspace-c')).toHaveAttribute('data-active', 'false');
    expect(screen.getByTestId('site-slot-c')).toHaveAttribute('data-active', 'false');
    expect(screen.getByTestId('site-slot-d')).toHaveAttribute('data-active', 'true');
  });

  it('regression: the surface draws no header or way back of its own — the object panel carries it', async () => {
    await seedLocalWorkspace('site-e-files', { 'index.html': '<h1>E</h1>' });
    const nodes = [site('e', 'site-e-files')];
    renderSurface(<CanvasAppSurface nodes={nodes} session={sessionOn(nodes, 'e')} persistence="local" sessionTitle="" />);
    await screen.findByTestId('workspace-e');
    expect(screen.queryByRole('button', { name: /^Back to the (board|world)$/ })).toBeNull();
  });
});
