import { describe, expect, it } from 'vitest';
import {
  chunk, confidentDoomLoopTrigger, errorMessage, messageText, upstreamErrorFrames,
} from './events';
import { createResponsesTranslator } from './translator';

describe('responsesStream/events', () => {
  it('chunk wraps a body in the chat.completion.chunk envelope', () => {
    const frame = chunk('id1', 'm', { choices: [] });
    expect(frame.startsWith('data: ')).toBe(true);
    expect(JSON.parse(frame.slice(6))).toEqual({ id: 'id1', object: 'chat.completion.chunk', model: 'm', choices: [] });
  });

  it('upstreamErrorFrames yields an error frame then [DONE]', () => {
    const [err, done] = upstreamErrorFrames('boom');
    expect(JSON.parse(err!.slice(6))).toEqual({ error: { message: 'boom', type: 'upstream_error' } });
    expect(done).toBe('data: [DONE]\n\n');
  });

  it('errorMessage reads string, nested and default shapes', () => {
    expect(errorMessage({ error: 'x' })).toBe('x');
    expect(errorMessage({ response: { error: { message: 'y' } } })).toBe('y');
    expect(errorMessage({})).toBe('Responses stream failed');
  });

  it('messageText joins output_text parts only', () => {
    expect(messageText({ content: [{ type: 'output_text', text: 'a' }, { type: 'refusal', text: 'z' }, { type: 'output_text', text: 'b' }] })).toBe('ab');
    expect(messageText({})).toBe('');
  });

  it('confidentDoomLoopTrigger honours the threshold and ignores other kinds', () => {
    expect(confidentDoomLoopTrigger({ doom_loop_check: { triggers: ['low_logprob', 'tail_repetition:8@thinking'] } })).toBe('tail_repetition:8@thinking');
    expect(confidentDoomLoopTrigger({ doom_loop_check: { triggers: ['tail_repetition:65@response'] } })).toBeNull();
    expect(confidentDoomLoopTrigger({})).toBeNull();
  });
});

describe('responsesStream/translator', () => {
  it('regression: a stream that ends with no terminal frame is finished once at EOF', () => {
    const t = createResponsesTranslator({ model: 'm' });
    t.translate({ type: 'response.output_text.delta', delta: 'hi' });
    const frames = t.finishAtEof();
    expect(frames).toHaveLength(2);
    expect(JSON.parse(frames[0]!.slice(6)).choices[0].finish_reason).toBe('stop');
    expect(frames[1]).toBe('data: [DONE]\n\n');
    expect(t.isClosed()).toBe(true);
    expect(t.finishAtEof()).toEqual([]);
  });

  it('regression: finished items are handed over exactly once after response.completed', () => {
    const t = createResponsesTranslator({ model: 'm' });
    t.translate({ type: 'response.completed', response: { output: [{ type: 'reasoning', id: 'r' }] } });
    expect(t.takeFinishedItems()).toEqual([{ type: 'reasoning', id: 'r' }]);
    expect(t.takeFinishedItems()).toBeNull();
  });
});
