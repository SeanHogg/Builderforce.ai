// @vitest-environment jsdom
/** regression: Connect was refused unless two objects were selected already. It is a tool now: the next two picks are its ends. */
import { useMemo, useState, type ReactNode } from 'react';
import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConnectingState } from '../canvasBoardTypes';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useConnectPress, useConnectTool } from './useConnectTool';
import { useToolEscape } from './useToolEscape';

const node = (id: string, data: object = { kind: 'note' }) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { title: id, ...data } });
const NODES = [node('a'), node('b'), node('held'), node('branch', { kind: 'flowStep', stepKind: 'branch' })];
const t = (key: string) => key;
const onConnect = vi.fn(), setStreet = vi.fn(), setNotice = vi.fn(), select = vi.fn(), setCanvasGesture = vi.fn(), setDrawing = vi.fn(), cancelPlacing = vi.fn();
const HELD = new Set(['held']);
afterEach(() => vi.clearAllMocks());

interface Given { nodes?: object[]; edges?: object[]; drawing?: object | null; canvasGesture?: string; canEdit?: boolean; start?: ConnectingState | null }

/** The tool over a board whose own state keeps what is in hand. */
function tool(first: Given = {}) {
  let given = first;
  function Board({ children }: { children: ReactNode }) {
    const [connecting, setConnecting] = useState<ConnectingState | null>(given.start ?? null);
    const { nodes = NODES, edges = [], drawing = null, canvasGesture = 'pan', canEdit = true } = given;
    const session = useMemo(() => ({ canEdit }), [canEdit]);
    return <CanvasTestValues board={{ nodes, edges, setNotice } as never} session={session}
      boardState={{ connecting, setConnecting, setStreet, drawing, setDrawing, canvasGesture, setCanvasGesture, t } as never}
      actions={{ interaction: { onConnect, connectHeld: HELD }, intake: { cancelPlacing } } as never}>{children}</CanvasTestValues>;
  }
  const { result, rerender, unmount } = renderHook(() => { useToolEscape(); return { bar: useConnectPress(), ground: useConnectTool(select) }; }, { wrapper: Board });
  return { now: () => result.current, unmount, next: (more: Given) => { given = { ...given, ...more }; rerender(); }, pick: (id: string) => act(() => result.current.ground!.pick(id)) };
}

describe('Connect in hand', () => {
  it('regression: the first pick is where the connection starts, the second where it goes, and then it is put down', () => {
    const { now, pick } = tool();
    expect(now().ground).toBeNull();
    act(() => now().bar.press());
    expect([now().bar.on, now().ground!.from]).toEqual([true, null]);
    // One tool in hand at a time.
    expect(cancelPlacing).toHaveBeenCalledTimes(1);
    expect(setCanvasGesture).toHaveBeenCalledWith('pan');
    pick('object:a');
    expect(now().ground!.from).toBe('object:a');
    expect(select).toHaveBeenLastCalledWith(['object:a'], 'only');
    expect(onConnect).not.toHaveBeenCalled();
    pick('object:b');
    expect(onConnect).toHaveBeenCalledExactlyOnceWith({ source: 'a', target: 'b', sourceHandle: null, targetHandle: null });
    expect([now().bar.on, now().ground]).toEqual([false, null]);
  });

  it('regression: the details of the street then open, and two that are connected already are not connected again', () => {
    const joined = tool({ start: { from: 'a' }, edges: [{ id: 'ba', source: 'b', target: 'a' }] });
    joined.pick('object:b');
    expect(onConnect).not.toHaveBeenCalled();
    expect(setStreet).toHaveBeenCalledExactlyOnceWith({ one: 'a', other: 'b' });
    joined.unmount();
    tool({ start: { from: 'a' } }).pick('object:b');
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(setStreet).toHaveBeenCalledTimes(2);
  });

  it('regression: with one selected only the second is picked, and pressed again it is put down', () => {
    const { now } = tool();
    act(() => now().bar.press('a'));
    expect(now().ground!.from).toBe('object:a');
    act(() => now().bar.press());
    expect(now().ground).toBeNull();
    expect(onConnect).not.toHaveBeenCalled();
  });

  it('regression: what cannot be an end leaves it in hand, and an object another person holds says so', () => {
    const { now, pick } = tool({ start: { from: 'a' } });
    pick('object:held');
    expect(setNotice).toHaveBeenCalledExactlyOnceWith('noticeObjectLocked');
    pick('object:a');
    pick('town:run');
    pick('object:gone');
    expect(onConnect).not.toHaveBeenCalled();
    expect(now().ground!.from).toBe('object:a');
  });

  it('regression: from a step that decides both ends are selected, and which way out is asked before anything is connected', () => {
    const { now, pick } = tool({ start: { from: 'branch' } });
    expect(now().bar.asked).toBe(false);
    pick('object:b');
    expect(select).toHaveBeenLastCalledWith(['object:branch', 'object:b'], 'only');
    expect(onConnect).not.toHaveBeenCalled();
    expect([now().bar.asked, now().ground]).toEqual([true, null]);
  });

  it.each<[string, Given]>([['the pen', { drawing: { tool: 'pen' } }], ['the selecting box', { canvasGesture: 'select' }], ['no right to edit', { canEdit: false }]])('regression: %s puts it down', (_name, more) => {
    const { now, next } = tool({ start: { from: null } });
    expect(now().bar.on).toBe(true);
    next(more);
    expect(now().bar.on).toBe(false);
  });

  it('begins again when the object it started from is gone', () => {
    const { now, next } = tool({ start: { from: 'a' } });
    next({ nodes: NODES.slice(1) });
    expect(now().ground!.from).toBeNull();
  });
});

describe('Escape with another tool in hand', () => {
  const escape = () => fireEvent.keyDown(document.body, { key: 'Escape' });

  it('regression: puts down the pen, or the selecting box, and takes the key', () => {
    const pen = tool({ drawing: { tool: 'pen' } });
    expect(escape()).toBe(false);
    expect(setDrawing).toHaveBeenCalledExactlyOnceWith(null);
    pen.unmount();
    const box = tool({ canvasGesture: 'select' });
    expect(escape()).toBe(false);
    expect(setCanvasGesture).toHaveBeenCalledExactlyOnceWith('pan');
    box.unmount();
  });

  it('leaves the key alone with nothing in hand', () => {
    const { unmount } = tool();
    expect(escape()).toBe(true);
    unmount();
  });
});
