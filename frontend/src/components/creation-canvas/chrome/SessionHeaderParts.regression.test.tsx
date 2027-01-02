// @vitest-environment jsdom
/** regression: what the header says about saving, and what it does not say where it has nothing to. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { baseDeclarations, mediaDeclarations } from '../../../../../packages/knowledge-graph-view/src/testCss';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { SessionHeaderParts } from './SessionHeaderParts';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
const sync = vi.hoisted(() => ({ status: null as { state: string; pending: number } | null }));
vi.mock('@/lib/localFirst/useStudioSyncStatus', () => ({ useStudioSyncStatus: () => sync.status }));
vi.mock('./HeaderPeople', () => ({ HeaderPeople: () => null }));

const parts = (persistence: 'local' | 'server') => render(<CanvasTestValues session={{ persistence }}><SessionHeaderParts /></CanvasTestValues>).container;
const css = (file: string) => readFileSync(resolve(__dirname, '../styles', file), 'utf8');

it('regression: a device that cannot keep the session has no empty place for Saved', () => {
  sync.status = null;
  expect(parts('server').querySelector('[data-header-part="saved"]')).toBeNull();
});

it('regression: a saved session says so, and a guest\'s board says it is saved in this browser', () => {
  sync.status = { state: 'idle', pending: 0 };
  const server = parts('server');
  expect(server.querySelector('[data-header-part="saved"] [role="status"]')).not.toBeNull();
  expect(screen.queryByTestId('canvas-save-chip')).toBeNull();
  parts('local');
  expect(screen.getByTestId('canvas-save-chip')).toHaveTextContent('Saved in this browser');
});

it('regression: the words are hidden only from 1100px down', () => {
  const header = css('sessionHeader.module.css');
  const words = ".saved :global([role='status']):is([data-state='idle'], [data-state='syncing']) > span:last-child";
  expect(baseDeclarations(header, words)).toBe('');
  expect(mediaDeclarations(header, '@container (max-width:1100px)', words)).toContain('clip-path:inset(50%)');
  expect(mediaDeclarations(css('studioHeader.module.css'), '@container (max-width:1100px)', '.saveChip > .pillText')).toContain('clip-path:inset(50%)');
  // In a phone's project menu there is room for them.
  expect(baseDeclarations(css('studioHeader.module.css'), ':global(.aw-header-fold) .pillText')).toContain('position:static');
});

it('regression: the saved dot and the faces have the design\'s sizes, and a narrow header keeps the agents\' heads', () => {
  const header = css('sessionHeader.module.css');
  const well = baseDeclarations(header, ".saved :global([role='status']):is([data-state='idle'], [data-state='syncing'])");
  for (const rule of ['gap:7px', 'padding:0 8px', 'color:var(--canvas-muted)', 'font-size:13px']) expect(well).toContain(rule);
  const face = baseDeclarations(header, '.faces > i');
  for (const rule of ['width:28px', 'font:700 11px', 'var(--face,var(--canvas-accent)) 26%']) expect(face).toContain(rule);
  expect(baseDeclarations(header, '.faces > i + i')).toContain('margin-left:-4px');
  expect(mediaDeclarations(header, '@container (max-width:784px)', '.faces > i:not(:first-child)')).toContain('display:none');
});

it('regression: the header is as wide as the page with the chat open, and the chat starts under it at the one height', () => {
  const region = baseDeclarations(css('sessionHeader.module.css'), '.region');
  expect(region).toContain('left:0;right:0');
  expect(region).not.toContain('--brain-dock');
  const canvas = readFileSync(resolve(__dirname, '../CreationCanvas.module.css'), 'utf8');
  expect(baseDeclarations(canvas, ".canvasShell:has([data-testid='canvas-header']) .brainDock")).toContain('top:var(--aw-header-height,52px)');
  const header = readFileSync(resolve(__dirname, '../../../../../packages/knowledge-graph-view/src/viewSpec/worldHeader.css'), 'utf8');
  expect(baseDeclarations(header, ':root')).toContain('--aw-header-height:52px');
  expect(baseDeclarations(header, '.aw-header')).toContain('height:var(--aw-header-height,52px)');
});
