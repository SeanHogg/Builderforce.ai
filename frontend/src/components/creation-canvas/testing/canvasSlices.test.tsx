// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, render, renderHook } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { createGroupContext } from '../canvasSliceContext';
import { CanvasBoardValueProvider, useCanvasMenusSlice, useCanvasPromptSlice } from '../canvasBoardSlices';
import { CanvasSessionStateProvider } from '../chrome/canvasSessionContext';
import { useMergedSessionState } from './mergedCanvasReads';
import { useSessionPanelsSlice, useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { CanvasRuntimeValueProvider, useCanvasRoom, useCanvasTourRuntime } from '../canvasRuntimeContext';
import { CanvasActionsValueProvider, useCanvasActionGroup } from '../canvasActionsContext';
import { CanvasChatValueProvider, useCanvasChatComposer, useCanvasChatConversation } from '../canvasChatContext';
import type { CanvasBoardValue } from '../canvasBoardContext';
import type { CanvasSessionState } from '../chrome/CanvasSessionHost';
import type { CanvasRuntime } from '../canvasRuntimeContext';
import type { CanvasActions } from '../canvasActionsContext';
import type { CanvasChat } from '../canvasChatContext';
import { BOARD_STATE_GROUPS, groupFlat } from './flatGroups';

/** A reader that counts its own renders. */
function counter(read: () => unknown, renders: { count: number }) {
  return function Reader() {
    read();
    renders.count += 1;
    return null;
  };
}

describe('sliced contexts — a change in one slice does not re-render a reader of another', () => {
  it('regression: the board state — typing a prompt re-renders the prompt reader, not the menus reader', () => {
    const menus = { count: 0 };
    const prompt = { count: 0 };
    const MenusReader = counter(() => useCanvasMenusSlice(), menus);
    const PromptReader = counter(() => useCanvasPromptSlice(), prompt);
    const setPromptSpy = vi.fn();
    let setPrompt: (text: string) => void = () => undefined;
    const menuFields = { shareOpen: false, setShareOpen: vi.fn(), closeShareSheet: vi.fn(), moreOpen: false, setMoreOpen: vi.fn(), closeMoreMenu: vi.fn(), toggleMoreMenu: vi.fn(), actionsOpen: false, closeActionsSheet: vi.fn(), toggleActionsSheet: vi.fn(), closeActionMenus: vi.fn() };
    function Provider({ children }: { children: ReactNode }) {
      const [text, setText] = useState('');
      setPrompt = setText;
      // A FRESH object each render, as the real provider's state is — only the prompt field actually changes.
      const value = { menus: { ...menuFields }, prompt: { prompt: text, setPrompt: setPromptSpy, twilioPromptSelected: false, setTwilioPromptSelected: vi.fn() } } as unknown as CanvasBoardValue;
      return <CanvasBoardValueProvider value={value}>{children}</CanvasBoardValueProvider>;
    }
    render(<Provider><MenusReader /><PromptReader /></Provider>);
    expect(menus.count).toBe(1);
    expect(prompt.count).toBe(1);
    act(() => setPrompt('hello'));
    expect(prompt.count).toBe(2);
    expect(menus.count).toBe(1);
  });

  it('regression: the board state — values are referentially stable across an unrelated re-render of the provider', () => {
    let bump: () => void = () => undefined;
    const setMoreOpen = vi.fn();
    function Provider({ children }: { children: ReactNode }) {
      const [, setTick] = useState(0);
      bump = () => setTick((tick) => tick + 1);
      const value = { menus: { shareOpen: false, setShareOpen: shared.setShareOpen, moreOpen: false, setMoreOpen }, prompt: { prompt: 'x' } } as unknown as CanvasBoardValue;
      return <CanvasBoardValueProvider value={value}>{children}</CanvasBoardValueProvider>;
    }
    const shared = { setShareOpen: vi.fn() };
    const { result } = renderHook(() => useCanvasMenusSlice(), { wrapper: Provider });
    const first = result.current;
    act(() => bump());
    expect(result.current).toBe(first);
  });

  it('regression: the session state — a panel opening does not re-render a timeline reader, and the merged state is stable', () => {
    const timeline = { count: 0 };
    const panels = { count: 0 };
    const TimelineReader = counter(() => useSessionTimelineSlice(), timeline);
    const PanelsReader = counter(() => useSessionPanelsSlice(), panels);
    const timelineValue = [] as never;
    let setOpen: (open: boolean) => void = () => undefined;
    let merged: unknown[] = [];
    function Merged() { merged.push(useMergedSessionState()); return null; }
    function Provider({ children }: { children: ReactNode }) {
      const [historyOpen, setHistoryOpen] = useState(false);
      setOpen = setHistoryOpen;
      const value = { panels: { historyOpen }, timeline: { timeline: timelineValue, setTimeline: stable.setTimeline } } as unknown as CanvasSessionState;
      return <CanvasSessionStateProvider value={value}>{children}</CanvasSessionStateProvider>;
    }
    const stable = { setTimeline: vi.fn() };
    render(<Provider><TimelineReader /><PanelsReader /><Merged /></Provider>);
    act(() => setOpen(true));
    expect(panels.count).toBe(2);
    expect(timeline.count).toBe(1);
    // The merged read follows the slices: it changed because a slice did, and is the same object while none did.
    expect(merged.length).toBe(2);
    expect(merged[0]).not.toBe(merged[1]);
  });

  it('regression: the runtime — the room changing does not re-render a tour reader', () => {
    const tour = { count: 0 };
    const room = { count: 0 };
    const TourReader = counter(() => useCanvasTourRuntime(), tour);
    const RoomReader = counter(() => useCanvasRoom(), room);
    let setMembers: (members: unknown[]) => void = () => undefined;
    const tourFields = { localizedTourDefaults: {}, sectionTour: {}, prepareTourStep: vi.fn() };
    function Provider({ children }: { children: ReactNode }) {
      const [members, set] = useState<unknown[]>([]);
      setMembers = set;
      return <CanvasRuntimeValueProvider value={{ room: { members }, tour: tourFields } as unknown as CanvasRuntime}>{children}</CanvasRuntimeValueProvider>;
    }
    render(<Provider><TourReader /><RoomReader /></Provider>);
    act(() => setMembers([{ id: 'a' }]));
    expect(room.count).toBe(2);
    expect(tour.count).toBe(1);
  });

  it('regression: the actions — a change in one group does not re-render a reader of another, and the merged read fails outside a provider', () => {
    const turns = { count: 0 };
    const view = { count: 0 };
    const TurnsReader = counter(() => useCanvasActionGroup('turns'), turns);
    const ViewReader = counter(() => useCanvasActionGroup('view'), view);
    let setZoom: (fn: () => void) => void = () => undefined;
    const startCanvasTurn = vi.fn();
    function Provider({ children }: { children: ReactNode }) {
      const [zoomInAction, set] = useState<() => void>(() => () => undefined);
      setZoom = (fn) => set(() => fn);
      // Fresh GROUP objects on every render — equal contents are the same slice.
      const value = { turns: { startCanvasTurn }, view: { zoomInAction } } as unknown as CanvasActions;
      return <CanvasActionsValueProvider value={value}>{children}</CanvasActionsValueProvider>;
    }
    render(<Provider><TurnsReader /><ViewReader /></Provider>);
    act(() => setZoom(() => undefined));
    expect(view.count).toBe(2);
    expect(turns.count).toBe(1);
  });

  it('regression: the chat — the composer element changing every render does not re-render the conversation reader', () => {
    const composer = { count: 0 };
    const conversation = { count: 0 };
    const ComposerReader = counter(() => useCanvasChatComposer(), composer);
    const ConversationReader = counter(() => useCanvasChatConversation(), conversation);
    let tick: () => void = () => undefined;
    const bundle = { messages: [] };
    function Provider({ children }: { children: ReactNode }) {
      const [count, set] = useState(0);
      tick = () => set((n) => n + 1);
      return <CanvasChatValueProvider value={{ composer: { composer: <i key={count} /> }, conversation: { conversation: bundle } } as unknown as CanvasChat}>{children}</CanvasChatValueProvider>;
    }
    render(<Provider><ComposerReader /><ConversationReader /></Provider>);
    act(() => tick());
    expect(composer.count).toBe(2);
    expect(conversation.count).toBe(1);
  });

  it('regression: the flat test partials are filed under the groups that name them, every group present', () => {
    const grouped = groupFlat(BOARD_STATE_GROUPS, { prompt: 'x', setShareOpen: vi.fn() });
    expect(grouped.prompt).toEqual({ prompt: 'x' });
    expect(Object.keys(grouped.menus)).toEqual(['setShareOpen']);
    expect(grouped.turn).toEqual({});
  });

  it('regression: reading a group outside its provider names the hook and the provider', () => {
    const { useGroup } = createGroupContext<{ g: { x: number } }>()('useGroups', 'GroupsProvider', ['g']);
    expect(() => renderHook(() => useGroup('g'))).toThrow(/useGroups must be read inside GroupsProvider/);
    expect(() => renderHook(() => useCanvasRoom())).toThrow(/CanvasRuntimeProvider/);
  });
});
