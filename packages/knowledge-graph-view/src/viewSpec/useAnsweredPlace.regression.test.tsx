// @vitest-environment jsdom
/** regression: every host answers a press on a place through the one hook: it opens, or a panel titled with the place says why it cannot. */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
import { useAnsweredPlace } from './useAnsweredPlace';
import type { WorldAbsence } from './worldHostContract';

afterEach(cleanup);

const COPY = { absentConnecting: 'Verbinden…' }, FILES = { title: 'Files' };
const answers = (first: WorldAbsence | null) => renderHook(({ absence }) => useAnsweredPlace(absence, COPY), { initialProps: { absence: first } });
type Shown = ReturnType<typeof answers>['result'];
const said = (shown: Shown) => render(<div>{shown.current.objectView!.body}</div>).getByRole('status').textContent;

it('regression: a place opens where it can, and where it cannot its panel says why in the reader\'s words', () => {
    const open = vi.fn(), { result, rerender } = answers(null);
    act(() => result.current.press(FILES, open));
    expect(open).toHaveBeenCalledOnce();
    expect(result.current.objectView).toBeUndefined();
    rerender({ absence: 'connecting' });
    act(() => result.current.press(FILES, open));
    expect(open).toHaveBeenCalledOnce();
    expect(result.current.objectView).toMatchObject({ title: 'Files', running: false });
    expect(said(result)).toBe('Verbinden…');
});

it('regression: the reason is told only for as long as it is so, and until it is closed or something else is pressed', () => {
    const { result, rerender } = answers('connecting');
    act(() => result.current.press(FILES, vi.fn()));
    rerender({ absence: 'unreachable' });
    expect(result.current.objectView).toBeUndefined();
    act(() => result.current.press(FILES, vi.fn()));
    expect(said(result)).toBe(AGENT_WORLD_COPY_EN.absentUnreachable);
    act(() => result.current.objectView!.onClose!());
    expect(result.current.objectView).toBeUndefined();
    act(() => result.current.press(FILES, vi.fn()));
    act(() => result.current.hush());
    expect(result.current.objectView).toBeUndefined();
});

it('a press on what is no place of these is the host\'s to answer, also while none can be opened', () => {
    const open = vi.fn(), { result } = answers('connecting');
    act(() => result.current.press(undefined, open));
    expect(open).toHaveBeenCalledOnce();
    expect(result.current.objectView).toBeUndefined();
});
