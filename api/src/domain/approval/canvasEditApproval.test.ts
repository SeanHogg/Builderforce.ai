import { describe, expect, it } from 'vitest';
import { CANVAS_EDIT_ACTION, readCanvasEditRequest, withoutBoardContent, type CanvasEditRequest } from './canvasEditApproval';

const request: CanvasEditRequest = {
  sessionId: 's1', agentRef: 'seat:finance', agentName: 'Finance', tool: 'canvas.objects.update', args: { objectId: 'o1', fields: { title: 'Salaries' } },
  objectIds: ['o1'], creates: false, callKey: 'k', runId: 9,
};
const row = (metadata: string | null, actionType = CANVAS_EDIT_ACTION) => ({ id: 'ap-1', actionType, metadata });

describe('readCanvasEditRequest', () => {
  it('reads a whole stored request', () => {
    expect(readCanvasEditRequest(row(JSON.stringify(request)))).toEqual(request);
  });

  it.each([
    ['another action', row(JSON.stringify(request), 'deploy')],
    ['no metadata', row(null)],
    ['text that is not JSON', row('{')],
    ['no arguments', row(JSON.stringify({ ...request, args: 'x' }))],
    ['no list of objects', row(JSON.stringify({ ...request, objectIds: undefined }))],
    ['objects that are not ids', row(JSON.stringify({ ...request, objectIds: [1] }))],
    ['nothing said about adding', row(JSON.stringify({ ...request, creates: 'no' }))],
  ])('answers null for %s, so it is never applied', (_what, stored) => {
    expect(readCanvasEditRequest(stored)).toBeNull();
  });
});

describe('withoutBoardContent', () => {
  it('keeps what the change is about and drops what it says', () => {
    const shown = withoutBoardContent(row(JSON.stringify(request)));
    expect(shown.metadata).not.toContain('Salaries');
    expect(JSON.parse(shown.metadata!)).toEqual({
      sessionId: 's1', agentRef: 'seat:finance', agentName: 'Finance', tool: 'canvas.objects.update', objectIds: ['o1'], creates: false, runId: 9,
    });
  });

  it('drops metadata it cannot read, and leaves every other approval alone', () => {
    expect(withoutBoardContent(row('Salaries')).metadata).toBe('{}');
    const other = row('{"a":1}', 'deploy');
    expect(withoutBoardContent(other)).toBe(other);
  });
});
