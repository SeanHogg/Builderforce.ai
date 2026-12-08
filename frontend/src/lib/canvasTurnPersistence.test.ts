import { describe, expect, it, vi } from 'vitest';
import { canvasTurnPersistence } from './canvasTurnPersistence';

const setup = (tools: string[] = []) => {
  const appendTimeline = vi.fn(() => 'id');
  const onReply = vi.fn();
  const port = canvasTurnPersistence({ appendTimeline, scope: { scope: 'canvas', objectIds: ['o1'] }, author: { kind: 'brain', ref: 'brain', name: 'Brain' }, rowKey: 'req', toolsSoFar: () => tools, onReply });
  return { appendTimeline, onReply, port };
};
const send = (port: ReturnType<typeof setup>['port'], rows: Array<Record<string, unknown>>) => port.sendMessages!(0, rows as never);

describe('canvasTurnPersistence', () => {
  it('an assistant row goes to the timeline authored by the turn\'s author, with the model and tools', async () => {
    const { appendTimeline, onReply, port } = setup(['canvas_add_object']);
    await send(port, [{ role: 'assistant', content: 'done', metadata: JSON.stringify({ model: 'm1' }) }]);
    expect(appendTimeline).toHaveBeenCalledWith('assistant', 'done', expect.objectContaining({ authoredBy: { kind: 'brain', ref: 'brain', name: 'Brain' }, model: 'm1', tools: ['canvas_add_object'], objectIds: ['o1'] }), expect.any(String));
    expect(onReply).toHaveBeenCalledWith('done');
  });

  it('regression: a tool step row is kept as a system row flagged metadata.step', async () => {
    const { appendTimeline, port } = setup();
    await send(port, [{ role: 'tool', content: '', metadata: JSON.stringify({ label: 'canvas_add_object' }) }]);
    expect(appendTimeline).toHaveBeenCalledWith('system', 'canvas_add_object', expect.objectContaining({ step: { label: 'canvas_add_object' } }), expect.any(String));
  });

  it('a replayed event key keeps its id, so the timeline never duplicates it', async () => {
    const { appendTimeline, port } = setup();
    await send(port, [{ role: 'user', content: 'hi', eventKey: 'k1' }]);
    expect(appendTimeline).toHaveBeenCalledWith('user', 'hi', expect.anything(), 'k1');
  });

  it('returns one saved message per row, in order', async () => {
    const { port } = setup();
    const saved = await send(port, [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]);
    expect(saved.map((m: { content: string }) => m.content)).toEqual(['a', 'b']);
  });
});
