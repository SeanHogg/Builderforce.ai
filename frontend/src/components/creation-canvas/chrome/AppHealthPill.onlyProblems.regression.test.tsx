// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactElement } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearBuildFailures, recordBuildFailure } from '@/lib/buildDiagnostics';
import { cssRules } from '../../../../../packages/knowledge-graph-view/src/testCss';
import { CanvasTestValues } from '../testing/CanvasTestValues';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
// The region's test reads what the region hands the chrome as `health`, drawn on its own.
vi.mock('./CanvasTopChrome', () => ({ CanvasTopChrome: ({ health }: { health: ReactElement | false }) => <div data-testid="chrome">{health}</div> }));
vi.mock('./CanvasDesktopCommandBar', () => ({ CanvasDesktopCommandBar: () => null }));
vi.mock('./CanvasInviteSheet', () => ({ CanvasInviteSheet: () => null }));
vi.mock('./CanvasBoardMenu', () => ({ CanvasBoardMenu: () => null }));
const world = vi.hoisted(() => ({ onStage: true }));
vi.mock('../stage/useWorldOnStage', () => ({ useWorldOnStage: () => world.onStage }));

const { CanvasHeaderRegion } = await import('../regions/CanvasHeaderRegion');

/*
 * regression: on a phone the World's health chip was a full-width row holding only a tick, and it pushed the World down.
 * Over the World it is drawn only when the app has problems, at its own width with its count; on a surface drawn on its own it is always drawn.
 */

const APP_ID = 4711;
const fail = (message: string) => recordBuildFailure(APP_ID, { source: 'build', message });

function renderHeader({ phone, onStage, app = true }: { phone: boolean; onStage: boolean; app?: boolean }) {
  world.onStage = onStage;
  render(
    <CanvasTestValues
      host={{}}
      boardState={{ title: 'Plan', surface: 'room', surfaceDef: {}, setSurface: vi.fn(), barCollapsed: false, phoneViewport: phone, presentMode: false } as never}
      runtime={{ lensDef: { chrome: { topChrome: true, commandBar: false } }, showApp: vi.fn(), sessionApp: { app: app ? { store: { id: APP_ID } } : null } } as never}
      actions={{ handlers: { share: { run: vi.fn() } }, brain: { rosterMembers: [] } } as never}
      chat={{ promptControlProps: null } as never}
    ><CanvasHeaderRegion /></CanvasTestValues>,
  );
  return screen.getByTestId('chrome');
}

afterEach(() => { cleanup(); clearBuildFailures(APP_ID); });

describe('regression: the health chip with the World on screen', () => {
  it.each([['a phone', true], ['a desktop', false]])('regression: %s draws nothing at all while the app is healthy, or while there is no app', (_name, phone) => {
    expect(renderHeader({ phone, onStage: true })).toBeEmptyDOMElement();
    cleanup();
    expect(renderHeader({ phone, onStage: true, app: false })).toBeEmptyDOMElement();
  });

  it.each([['a phone', true], ['a desktop', false]])('regression: on %s it comes with its count when a problem is recorded, and goes when it is cleared', (_name, phone) => {
    const chrome = renderHeader({ phone, onStage: true });
    act(() => { fail('first'); fail('second'); });
    const chip = screen.getByRole('button', { name: /Problems \(2\)/ });
    expect(chip).toHaveTextContent('Problems (2)');
    expect(chip).toHaveAttribute('data-tone', 'error');
    expect(chip.parentElement?.className).toContain('problemsRow');
    act(() => clearBuildFailures(APP_ID));
    expect(chrome).toBeEmptyDOMElement();
  });

  it('regression: the chip keeps its own width at the start of the row, and its count is not hidden on a narrow screen', () => {
    const rules = cssRules(readFileSync(resolve(__dirname, '../styles/studioHeader.module.css'), 'utf8'));
    const bodyOf = (selector: string) => rules.filter((rule) => rule.within.length === 0 && rule.selectors.includes(selector)).map((rule) => rule.body).join(';');
    expect(bodyOf('.problemsRow')).toContain('align-self:flex-start');
    expect(bodyOf('.problemsRow .pillText')).toContain('position:static');
    expect(bodyOf('.problemsRow .pillText')).toContain('width:auto');
    expect(bodyOf('.problemsRow .pillText')).toContain('clip:auto');
  });
});

describe('regression: the health chip over a surface drawn on its own is unchanged', () => {
  it.each([
    ['a phone on another surface', { phone: true, onStage: false }],
    ['a desktop on another surface', { phone: false, onStage: false }],
  ])('regression: %s draws the bare chip, healthy or not', (_name, where) => {
    const chrome = renderHeader(where);
    const chip = screen.getByRole('button', { name: /No problems/ });
    expect(chip.parentElement).toBe(chrome);
    act(() => fail('first'));
    expect(screen.getByRole('button', { name: /Problems \(1\)/ }).parentElement).toBe(chrome);
  });
});
