// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { isEditableTarget, isSidebarHotkey, useSidebarCollapse } from './useSidebarCollapse';

const press = (init: KeyboardEventInit, target: EventTarget = document.body) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, 'target', { value: target });
  return event;
};

beforeEach(() => window.localStorage.clear());

describe('isEditableTarget', () => {
  it('is true for inputs, textareas and contenteditable, false for a plain element', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true);
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(isEditableTarget(editable)).toBe(true);
    expect(isEditableTarget(document.createElement('button'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('isSidebarHotkey', () => {
  it('accepts Ctrl+B and Cmd+B, in either case', () => {
    expect(isSidebarHotkey(press({ key: 'b', ctrlKey: true }))).toBe(true);
    expect(isSidebarHotkey(press({ key: 'B', metaKey: true }))).toBe(true);
  });
  it('rejects a bare B, other chords and extra modifiers', () => {
    expect(isSidebarHotkey(press({ key: 'b' }))).toBe(false);
    expect(isSidebarHotkey(press({ key: 'k', ctrlKey: true }))).toBe(false);
    expect(isSidebarHotkey(press({ key: 'b', ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isSidebarHotkey(press({ key: 'b', ctrlKey: true, altKey: true }))).toBe(false);
  });
  it('ignores Ctrl+B while typing in a field (that is bold, not the rail)', () => {
    expect(isSidebarHotkey(press({ key: 'b', ctrlKey: true }, document.createElement('textarea')))).toBe(false);
  });
});

describe('useSidebarCollapse', () => {
  it('regression: Ctrl+B toggles the rail, and nothing of it is stored', () => {
    const { result } = renderHook(() => useSidebarCollapse());
    expect(result.current.collapsed).toBe(true);
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true })); });
    expect(result.current.collapsed).toBe(false);
    expect(window.localStorage).toHaveLength(0);
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, bubbles: true })); });
    expect(result.current.collapsed).toBe(true);
    expect(window.localStorage).toHaveLength(0);
  });

  it('regression: a route that forces the rail closes the menu, and leaving it does not open the menu again', () => {
    const { result, rerender } = renderHook(({ forced }) => useSidebarCollapse(forced), { initialProps: { forced: false } });
    act(() => result.current.toggle());
    expect(result.current.collapsed).toBe(false);
    rerender({ forced: true });
    expect(result.current.collapsed).toBe(true);
    rerender({ forced: false });
    expect(result.current.collapsed).toBe(true);
  });

  it.each(['[', 'm', 'M'])('toggles on a bare %s, but not with Ctrl, held down, or while typing', (key) => {
    const { result } = renderHook(() => useSidebarCollapse());
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
    expect(result.current.collapsed).toBe(false);
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true })); });
    expect(result.current.collapsed).toBe(false);
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true })); });
    expect(result.current.collapsed).toBe(false);
    const field = document.createElement('textarea');
    document.body.appendChild(field);
    act(() => { field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
    expect(result.current.collapsed).toBe(false);
    field.remove();
  });

  it('regression: over the World, where [ folds the World\'s own panel, it does not open the menu as well', () => {
    const { result } = renderHook(() => useSidebarCollapse());
    const world = (event: KeyboardEvent) => event.preventDefault();
    window.addEventListener('keydown', world, true);
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true, cancelable: true })); });
    window.removeEventListener('keydown', world, true);
    expect(result.current.collapsed).toBe(true);
  });

  it('does not toggle from inside an input', () => {
    const { result } = renderHook(() => useSidebarCollapse());
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true })); });
    expect(result.current.collapsed).toBe(true);
    input.remove();
  });
});
