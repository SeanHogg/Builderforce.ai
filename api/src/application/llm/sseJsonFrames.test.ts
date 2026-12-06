import { describe, expect, it } from 'vitest';
import { createSseJsonReader, parseSseFrameJson } from './sseJsonFrames';

describe('parseSseFrameJson', () => {
  it('decodes JSON and skips empty, [DONE] and malformed payloads', () => {
    expect(parseSseFrameJson({ data: '{"a":1}' })).toEqual({ a: 1 });
    expect(parseSseFrameJson({ data: ' [DONE] ' })).toBeUndefined();
    expect(parseSseFrameJson({ data: '' })).toBeUndefined();
    expect(parseSseFrameJson({ data: '{nope' })).toBeUndefined();
  });
});

describe('createSseJsonReader', () => {
  it('reassembles a frame split across chunks, including a spaceless data: line', () => {
    const r = createSseJsonReader();
    expect(r.push('data:{"a"')).toEqual([]);
    expect(r.push(':1}\n\ndata: {"b":2}\n\n')).toEqual([{ json: { a: 1 } }, { json: { b: 2 } }]);
  });

  it('carries the event name and resets it per frame', () => {
    const r = createSseJsonReader();
    expect(r.push('event: x\ndata: {"a":1}\n\ndata: {"b":2}\n\n')).toEqual([
      { event: 'x', json: { a: 1 } },
      { json: { b: 2 } },
    ]);
  });

  it('skips [DONE] and flushes an unterminated final frame on end()', () => {
    const r = createSseJsonReader();
    expect(r.push('data: [DONE]\n\ndata: {"c":3}')).toEqual([]);
    expect(r.end()).toEqual([{ json: { c: 3 } }]);
  });

  it('regression: a CRLF-terminated stream parses the same as an LF one', () => {
    const r = createSseJsonReader();
    expect(r.push('data: {"a":1}\r\n\r\n')).toEqual([{ json: { a: 1 } }]);
  });
});
