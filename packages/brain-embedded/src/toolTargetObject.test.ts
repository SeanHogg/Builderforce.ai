import { describe, expect, it } from 'vitest';
import { createComposingActivity } from './composingActivity';
import { toolActivity, type BrainRunActivity } from './runActivity';
import { TOOL_OBJECT_ARGS, firstObjectId, streamedObjectIds, toolObjectIds } from './toolTargetObject';

describe('which board object a tool call is about (ONE reading)', () => {
  it('reads every object key in order, trimmed, blanks and non-strings dropped', () => {
    expect(TOOL_OBJECT_ARGS).toEqual(['objectId', 'sourceObjectId', 'sourceId']);
    expect(toolObjectIds({ sourceId: ' l ', objectId: 'o', sourceObjectId: '' })).toEqual(['o', 'l']);
    expect(toolObjectIds({ objectId: 4 })).toEqual([]);
    expect(toolObjectIds(['objectId'])).toEqual([]);
  });

  it('a streamed text yields each key\'s first complete id, and the first key wins', () => {
    expect(streamedObjectIds('{"sourceId":"a","sourceObjectId":"b"')).toEqual({ sourceId: 'a', sourceObjectId: 'b' });
    expect(firstObjectId({ sourceId: 'a', sourceObjectId: 'b' })).toBe('b');
    expect(streamedObjectIds('{"sourceId":"ab')).toEqual({});
    expect(streamedObjectIds('{"content":"x = {\\"sourceId\\":\\"zz\\"}"')).toEqual({});
  });

  it('regression: a diagram or link tool in flight names its object in the tool and composing phases', () => {
    expect(toolActivity('canvas_generate_diagram', { sourceObjectId: 'prd' }, 1, 1)).toMatchObject({ objectId: 'prd' });
    const published: BrainRunActivity[] = [];
    const c = createComposingActivity({ set: (a) => { published.push({ ...a }); }, repaint() {}, coalescedRepaint() {} }, { step: 1 });
    c.onDelta(0, { name: 'canvas_link_objects', argsFragment: '{"sourceId":"pr' });
    c.onDelta(0, { argsFragment: 'd","targetId":"spec"}' });
    expect(published.at(-1)).toMatchObject({ label: 'canvas_link_objects', objectId: 'prd' });
  });
});
