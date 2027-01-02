// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { WorldPlaceView } from '@builderforce/knowledge-graph-view';
import { PlaceOverWorldProvider, usePublishPlaceView } from '@/lib/canvas/placeOverWorld';
import { rememberWorld } from '@/lib/canvas/worldAddress';
import { clearPreviewPicks, getPreviewPicks } from '@/lib/workspace/previewPick';
import { installMatchMedia } from '@/test/phoneViewport';
import { registerCanvasComposer } from './canvasComposerSeed';
import { ASK_BRAIN_PICK_OWNER, planAskBrain, useAskBrain } from './useAskBrain';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: '/incidents',
  board: null as { sessionId: string } | null,
  brain: null as null | { setActiveChatId: ReturnType<typeof vi.fn>; setContext: ReturnType<typeof vi.fn>; setOpen: ReturnType<typeof vi.fn> },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  usePathname: () => h.pathname,
}));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({
  useOptionalActiveCanvas: () => (h.board ? { active: h.board } : null),
}));
vi.mock('@seanhogg/builderforce-brain-embedded', () => ({
  useOptionalBrainContext: () => h.brain,
}));

describe('planAskBrain', () => {
  it('stays put when the panel stands beside the composer', () => {
    expect(planAskBrain({ boardActive: true, panelIsOpen: true, beside: true })).toBe('compose');
  });

  it('closes the panel when it would sit on the composer', () => {
    expect(planAskBrain({ boardActive: true, panelIsOpen: true, beside: false })).toBe('compose-and-close');
  });

  it('has nothing to close when no panel is open', () => {
    expect(planAskBrain({ boardActive: true, panelIsOpen: false, beside: false })).toBe('compose');
  });

  it('opens the Brain panel when there is no board', () => {
    expect(planAskBrain({ boardActive: false, panelIsOpen: true, beside: false })).toBe('open-brain');
  });
});

describe('useAskBrain', () => {
  beforeEach(() => {
    h.push.mockClear();
    h.pathname = '/incidents';
    h.board = { sessionId: 'board-1' };
    h.brain = null;
    rememberWorld('/create/board-1');
    clearPreviewPicks();
  });
  afterEach(() => {
    clearPreviewPicks();
  });

  it('puts the row into the ONE composer as a context chip, with the prompt as its draft', () => {
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'TypeError in Menu', icon: 'sparkles', prompt: 'Fix this error' }));
    const [pick] = getPreviewPicks();
    expect(pick?.owner).toBe(ASK_BRAIN_PICK_OWNER);
    expect(pick?.anchor).toEqual({ kind: 'context', label: 'TypeError in Menu', icon: 'sparkles' });
  });

  it('closes the panel to the BOARD, by id, on a phone, where it is a sheet over the composer', () => {
    const viewport = installMatchMedia(390);
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'Row', prompt: 'p' }));
    viewport.restore();
    expect(h.push).toHaveBeenCalledWith('/create/board-1');
  });

  it('regression: a page at the full width of the World closes to the board too', () => {
    const view: WorldPlaceView = { key: '/incidents', title: 'Incidents', pageSlot: () => undefined, full: { on: true, toggle: () => undefined }, onClose: () => undefined };
    const Publish = () => { usePublishPlaceView(view); return null; };
    const { result } = renderHook(() => useAskBrain(), {
      wrapper: ({ children }: { children: ReactNode }) => <PlaceOverWorldProvider over><Publish />{children}</PlaceOverWorldProvider>,
    });
    act(() => result.current({ label: 'Row', prompt: 'p' }));
    expect(h.push).toHaveBeenCalledWith('/create/board-1');
  });

  it('regression: leaves the panel open when it stands beside the composer', () => {
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'Row', prompt: 'p' }));
    expect(h.push).not.toHaveBeenCalled();
    expect(getPreviewPicks()).toHaveLength(1);
  });

  it('regression: a page open over the whole World asks in the Brain panel, not in a board kept behind it', () => {
    rememberWorld('/create');
    h.brain = { setActiveChatId: vi.fn(), setContext: vi.fn(), setOpen: vi.fn() };
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'Row', prompt: 'p' }));
    expect(h.brain.setOpen).toHaveBeenCalledWith(true);
    expect(getPreviewPicks()).toHaveLength(0);
  });

  it('regression: hands the prompt to the on-screen board\'s registered composer, not to the DOM', () => {
    const seed = vi.fn();
    const off = registerCanvasComposer(seed);
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'Row', prompt: '  Fix this error ' }));
    expect(seed).toHaveBeenCalledWith('Fix this error');
    off();
  });

  it('with no prompt, still asks the composer to take focus', () => {
    const seed = vi.fn();
    const off = registerCanvasComposer(seed);
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'Row' }));
    expect(seed).toHaveBeenCalledWith('');
    off();
  });

  it('opening the Brain panel (no board) does not touch the composer', () => {
    h.board = null;
    const seed = vi.fn();
    const off = registerCanvasComposer(seed);
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'Row', prompt: 'p' }));
    expect(seed).not.toHaveBeenCalled();
    off();
  });

  it('a second ask replaces the first chip rather than stacking', () => {
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'First' }));
    act(() => result.current({ label: 'Second' }));
    expect(getPreviewPicks().map((pick) => (pick.anchor.kind === 'context' ? pick.anchor.label : ''))).toEqual(['Second']);
  });

  it('with no board, opens the Brain panel with the prompt and adds no chip', () => {
    h.board = null;
    h.brain = { setActiveChatId: vi.fn(), setContext: vi.fn(), setOpen: vi.fn() };
    const { result } = renderHook(() => useAskBrain());
    act(() => result.current({ label: 'Row', prompt: 'Set it up' }));
    expect(h.brain.setActiveChatId).toHaveBeenCalledWith(null);
    expect(h.brain.setContext).toHaveBeenCalledWith({ initialPrompt: 'Set it up' });
    expect(h.brain.setOpen).toHaveBeenCalledWith(true);
    expect(getPreviewPicks()).toHaveLength(0);
  });
});
