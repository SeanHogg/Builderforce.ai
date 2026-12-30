// @vitest-environment jsdom
/*
 * regression: on a 1280x720 screen the rail's session list was ~15px tall. It shared the squeeze with the much longer stage
 * list, and its cap was 140px (its own height measured before the sessions had loaded), so the active board's title and every
 * recent were clipped with no way to scroll to them.
 */
import { readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { baseDeclarations, mediaDeclarations } from '../../../packages/knowledge-graph-view/src/testCss';
import { SESSION_LIST_HEIGHT_STORAGE_KEY, SESSION_LIST_MIN_HEIGHT } from '@/lib/sessionListPreferences';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/dashboard' }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ hasTenant: true, tenant: null, user: null }) }));
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => null }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => null }));
vi.mock('@/components/canvas/CanvasSyncBadge', () => ({ CanvasSyncBadge: () => null }));
vi.mock('@/components/navigation/useRecentBoards', () => ({
  useRecentBoards: () => ({ entries: [], recent: [], setRecent: vi.fn(), drafts: [], deviceBoards: [], readDevice: vi.fn(), loading: false }),
}));

import { SessionList } from './SessionList';

// Path from the vitest root (`frontend/`), as in `sidebarRail.test.tsx`.
const CSS = readFileSync('src/app/globals.css', 'utf8');
const base = (selector: string) => baseDeclarations(CSS, selector);
const cap = (container: HTMLElement) => container.querySelector<HTMLElement>('.nav-sessions__scroll')!.style.getPropertyValue('--nav-sessions-height');

beforeEach(() => window.localStorage.clear());

describe('regression: the session list keeps its height on a short rail', () => {
  it('regression: the block does not shrink, and the one list box scrolls all of it', () => {
    expect(base('.nav-sessions')).toContain('flex:none');
    const list = base('.nav-sessions__scroll');
    expect(list).toContain('overflow-y:auto');
    expect(list).toContain('max-height:var(--nav-sessions-height)');
  });

  it('regression: the destinations below keep a few rows, reached by scrolling the rail', () => {
    expect(base('.nav-main')).toContain('overflow-y:auto');
    expect(base('.nav-section')).toMatch(/min-height:1\d\dpx/);
    expect(base('.nav-section')).toContain('overflow-y:auto');
  });

  it('regression: the smallest height holds the library link, the active board and two recents on a 720px screen', () => {
    const short = '@media (min-width: 768px) and (max-height: 800px)';
    const row = Number(/min-height:(\d+)px/.exec(mediaDeclarations(CSS, short, '.nav-sessions .nav-sessions__item'))![1]);
    const link = Number(/min-height:(\d+)px/.exec(base('.nav-sessions__more'))![1]);
    expect(mediaDeclarations(CSS, short, '.nav-sessions__label')).toContain('padding-top:var(--space-1)');
    // Two labels (a 17px line in 8px of padding), three rows with their 2px of rounding, three 4px gaps.
    expect(link + 2 * 25 + 3 * (row + 2) + 3 * 4).toBeLessThanOrEqual(SESSION_LIST_MIN_HEIGHT);
  });
});

describe('regression: the list\'s height is a choice, never a measurement of a list still loading', () => {
  it('regression: it opens at the smallest height, and a height stored under the old 140px minimum is raised to it', () => {
    expect(cap(render(<SessionList />).container)).toBe(`${SESSION_LIST_MIN_HEIGHT}px`);
    window.localStorage.setItem(SESSION_LIST_HEIGHT_STORAGE_KEY, '140');
    expect(cap(render(<SessionList />).container)).toBe(`${SESSION_LIST_MIN_HEIGHT}px`);
  });

  it('regression: the resizer still grows it and the choice is kept', () => {
    const { container } = render(<SessionList />);
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowDown' });
    expect(cap(container)).toBe(`${SESSION_LIST_MIN_HEIGHT + 24}px`);
    expect(window.localStorage.getItem(SESSION_LIST_HEIGHT_STORAGE_KEY)).toBe(String(SESSION_LIST_MIN_HEIGHT + 24));
  });
});
