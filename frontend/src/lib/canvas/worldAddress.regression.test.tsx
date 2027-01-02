// @vitest-environment jsdom
/** regression: a page of the workbench stands over the World the person was in, and every part of the shell reads that one answer. */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ pathname: '/projects', accountType: 'standard', hosted: true, board: null as string | null }));
vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { accountType: state.accountType } }) }));
vi.mock('./ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => ({ stageHosted: state.hosted, active: state.board ? { sessionId: state.board } : null }) }));

const { cameFromBoard, rememberWorld, useRememberWorld, useShownRoute, useWorldAddress, worldBehind } = await import('./worldAddress');

beforeEach(() => {
  Object.assign(state, { pathname: '/projects', accountType: 'standard', hosted: true, board: null });
  rememberWorld('/create');
});

describe('the World behind an address', () => {
  const open = { hosted: true, refused: false, board: null };

  it('regression: is the address itself on a World route, and the whole World under a page opened by its own address', () => {
    for (const path of ['/create', '/create/b1', '/media/b1']) expect(worldBehind(path, open), path).toBe(path);
    for (const path of ['/projects', '/settings', '/soc2', '/apps/insights']) expect(worldBehind(path, open), path).toBe('/create');
  });

  it('regression: is the session the person opened the page from, and no other board that is kept', () => {
    rememberWorld('/create/b1');
    expect(worldBehind('/projects', { ...open, board: 'b1' })).toBe('/create/b1');
    expect(worldBehind('/projects', { ...open, board: 'b2' })).toBe('/create');
    rememberWorld('/create');
    expect(worldBehind('/projects', { ...open, board: 'b1' })).toBe('/create');
  });

  it('regression: is none for an account that may not open it, without a stage, or under a page that keeps the whole screen', () => {
    expect(worldBehind('/settings', { ...open, refused: true })).toBeNull();
    expect(worldBehind('/projects', { ...open, hosted: false })).toBeNull();
    expect(worldBehind('/projects/7', open)).toBeNull();
  });
});

it('regression: a page\'s own address is no World, so the session stays the one it was opened from', () => {
  rememberWorld('/create/b1');
  rememberWorld('/projects');
  expect([cameFromBoard('b1'), cameFromBoard('b2')]).toEqual([true, false]);
});

it('regression: the route on show is the World\'s while a page is over it, else the page\'s own', () => {
  Object.assign(state, { pathname: '/create/b1', board: 'b1' });
  const { result, rerender } = renderHook(() => { useRememberWorld(); return [useWorldAddress(), useShownRoute()]; });
  expect(result.current).toEqual(['/create/b1', '/create/b1']);
  state.pathname = '/insights';
  rerender();
  expect(result.current).toEqual(['/create/b1', '/create/b1']);
  state.pathname = '/projects/7';
  rerender();
  expect(result.current).toEqual([null, '/projects/7']);
  Object.assign(state, { pathname: '/settings', accountType: 'freelancer' });
  rerender();
  expect(result.current).toEqual([null, '/settings']);
});
