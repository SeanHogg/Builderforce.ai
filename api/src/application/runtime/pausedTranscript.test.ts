import { describe, expect, it } from 'vitest';
import * as pause from './executionPause';
import {
  PAUSED_TOOL_RESULT_NOTE,
  coercePausedLoopState,
  parseLoopState,
  parseSurface,
  withPausedToolResults,
} from './pausedTranscript';

describe('pausedTranscript', () => {
  it('parseSurface defaults an unknown or missing surface to durable', () => {
    expect(parseSurface('container')).toBe('container');
    expect(parseSurface('github_actions')).toBe('github_actions');
    expect(parseSurface('nope')).toBe('durable');
    expect(parseSurface(null)).toBe('durable');
  });

  it('parseLoopState reads a stored state, drops non-string paths, and degrades to null on junk', () => {
    const raw = JSON.stringify({ messages: [{ role: 'user' }], writtenPaths: ['a', 3], step: 4 });
    expect(parseLoopState(raw)).toEqual({ messages: [{ role: 'user' }], writtenPaths: ['a'], step: 4 });
    expect(parseLoopState('not json')).toBeNull();
    expect(parseLoopState(JSON.stringify({ writtenPaths: [] }))).toBeNull();
    expect(parseLoopState(null)).toBeNull();
  });

  it('coercePausedLoopState refuses an empty transcript and defaults a bad step to 0', () => {
    expect(coercePausedLoopState({ messages: [] })).toBeNull();
    expect(coercePausedLoopState({ messages: [{ role: 'user' }], step: Number.NaN })).toEqual({ messages: [{ role: 'user' }], writtenPaths: [], step: 0 });
  });

  it('withPausedToolResults answers the asking call and leaves answered calls alone', () => {
    const out = withPausedToolResults([{ role: 'tool', tool_call_id: 'b', content: '{}' }], { askToolCallId: 'a', toolCallIds: ['b', 'c'] });
    expect(out.map((m) => m.tool_call_id)).toEqual(['b', 'a', 'c']);
    expect(JSON.parse(String(out[1]!.content))).toEqual({ ok: true, paused: true, note: PAUSED_TOOL_RESULT_NOTE });
  });

  it('executionPause re-exports the same helpers (one copy)', () => {
    expect(pause.withPausedToolResults).toBe(withPausedToolResults);
    expect(pause.coercePausedLoopState).toBe(coercePausedLoopState);
    expect(pause.PAUSED_TOOL_RESULT_NOTE).toBe(PAUSED_TOOL_RESULT_NOTE);
  });
});
