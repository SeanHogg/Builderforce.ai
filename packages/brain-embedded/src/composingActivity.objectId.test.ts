import { describe, expect, it } from 'vitest';
import { createComposingActivity, type ComposingSink } from './composingActivity';
import { activityObjectId, streamedObjectId, toolActivity, type BrainRunActivity } from './runActivity';

function recorder(): ComposingSink & { published: BrainRunActivity[] } {
  const published: BrainRunActivity[] = [];
  return { published, set(a) { published.push({ ...a }); }, repaint() {}, coalescedRepaint() {} };
}

const ID = 'dfffd248-b651-4791-bfa2-72036867d8df';

describe('the live activity names the board object a call is about', () => {
  it('regression: a tool-phase activity carries the call\'s objectId', () => {
    expect(toolActivity('canvas_edit_build_file', { objectId: ID, path: 'a.ts' }, 3, 10)).toMatchObject({ phase: 'tool', objectId: ID, detail: 'a.ts' });
    expect(toolActivity('canvas_edit_build_file', { path: 'a.ts' }, 3, 10)).not.toHaveProperty('objectId');
  });

  it('regression: a composing activity carries the objectId once it has streamed in whole, split across fragments', () => {
    const sink = recorder();
    const c = createComposingActivity(sink, { step: 2, now: () => 5 });
    c.onDelta(0, { name: 'canvas_write_build_file', argsFragment: '{"objectId":"dfffd248-b651' });
    expect(sink.published.at(-1)).not.toHaveProperty('objectId');
    c.onDelta(0, { argsFragment: '-4791-bfa2-72036867d8df","path":"web/src/x.ts","content":"' });
    expect(sink.published.at(-1)).toMatchObject({ phase: 'composing', label: 'canvas_write_build_file', objectId: ID });
    c.onDelta(0, { argsFragment: 'x'.repeat(4000) });
    expect(sink.published.at(-1)?.objectId).toBe(ID);
  });

  it('an objectId after a long content argument is still found', () => {
    const sink = recorder();
    const c = createComposingActivity(sink, { step: 1 });
    c.onDelta(0, { name: 'canvas_write_build_file', argsFragment: `{"path":"a.ts","content":"${'y'.repeat(3000)}",` });
    c.onDelta(0, { argsFragment: `"objectId":"${ID}"}` });
    expect(sink.published.at(-1)?.objectId).toBe(ID);
  });

  it('a second call in the turn publishes its own objectId, never the first one\'s', () => {
    const sink = recorder();
    const c = createComposingActivity(sink, { step: 1 });
    c.onDelta(0, { name: 'canvas_edit_build_file', argsFragment: `{"objectId":"${ID}"}` });
    c.onDelta(1, { name: 'canvas_run_build_command', argsFragment: '{"command":"npm run build"}' });
    expect(sink.published.at(-1)).toMatchObject({ label: 'canvas_run_build_command' });
    expect(sink.published.at(-1)).not.toHaveProperty('objectId');
  });

  it('reset forgets the objectId of the discarded attempt', () => {
    const sink = recorder();
    const c = createComposingActivity(sink, { step: 1 });
    c.onDelta(0, { name: 'canvas_edit_build_file', argsFragment: `{"objectId":"${ID}"}` });
    c.reset();
    c.onDelta(0, { name: 'canvas_edit_build_file', argsFragment: '{"path":"a.ts"' });
    expect(sink.published.at(-1)).not.toHaveProperty('objectId');
  });
});

describe('streamedObjectId / activityObjectId', () => {
  it('reads a complete id only, and not an escaped one inside a string value', () => {
    expect(streamedObjectId(`{"objectId": "${ID}"`)).toBe(ID);
    expect(streamedObjectId('{"objectId":"dfffd248')).toBeUndefined();
    expect(streamedObjectId('{"content":"const a = {\\"objectId\\":\\"zzz\\"}"')).toBeUndefined();
    expect(activityObjectId({ objectId: ` ${ID} ` })).toBe(ID);
    expect(activityObjectId({ objectId: 3 })).toBeUndefined();
    expect(activityObjectId(null)).toBeUndefined();
  });
});
