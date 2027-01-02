// @vitest-environment jsdom
/** regression: sent out over the whole World or to a town, the location went on naming the session that was entered. */
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { WorldSessions } from './sessions/worldSessions';
import { useAwayFromSession } from './useAwayFromSession';
import type { WorldVisit } from './useWorldVisit';

const at = (entered: string) => ({
    entered, list: ['a', 'b'].map((id, i) => ({ id, stand: { on: 'ground', auto: false, area: { x: i * 100, y: 0, w: 14, h: 10, hue: 1 } } })),
}) as unknown as Pick<WorldSessions, 'entered' | 'list'>;
const inA = { x: 7, z: 5, width: 20 }, far = { x: 7, z: 5, width: 2000 };
interface Props { visit?: WorldVisit | undefined; rest?: typeof inA | undefined; sessions: ReturnType<typeof at> }

it('regression: away once it is sent out, and back when the camera rests on the session\'s ground again', () => {
    const sessions = at('a');
    const { result, rerender } = renderHook(({ visit, rest, sessions: now }: Props) => useAwayFromSession(visit, rest, now), { initialProps: { rest: inA, sessions } as Props });
    expect(result.current).toBe(false);
    rerender({ visit: { town: null, nonce: 1 }, rest: inA, sessions });
    expect(result.current).toBe(true);
    // The flight is over, and the camera is far out.
    rerender({ rest: undefined, sessions });
    rerender({ rest: far, sessions });
    expect(result.current).toBe(true);
    rerender({ rest: { ...inA }, sessions });
    expect(result.current).toBe(false);
});

it('regression: entering another session ends it', () => {
    const { result, rerender } = renderHook(({ visit, rest, sessions: now }: Props) => useAwayFromSession(visit, rest, now), { initialProps: { visit: { town: 'run', nonce: 1 }, rest: inA, sessions: at('a') } as Props });
    expect(result.current).toBe(true);
    rerender({ rest: far, sessions: at('b') });
    expect(result.current).toBe(false);
});
