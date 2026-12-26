/** The line rewriter both SSE surfaces share, and the order the diagnostics surface ends a stream in. */
import { afterEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', async (original) => ({
  ...(await original<typeof import('../observability/caughtErrorReporter')>()), reportCaughtError: report,
}));

import { rewriteSseLines } from './sseLineRewrite';
import { instrumentStream } from './streamDiagnostics';

const where = { source: 'test', operation: 'rewrite' };
afterEach(() => { vi.restoreAllMocks(); report.mockClear(); });

function stream(chunks: Array<string | Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk);
      controller.close();
    },
  });
}

describe('rewriteSseLines', () => {
  it('hands over whole lines only, however the chunks cut them', async () => {
    const lines: string[] = [];
    const out = await new Response(rewriteSseLines(stream(['data: a', 'b\nda', 'ta: c\n']), where, (line) => { lines.push(line); return line.toUpperCase(); })).text();
    expect(lines.filter(Boolean)).toEqual(['data: ab', 'data: c']);
    expect(out).toBe('DATA: AB\nDATA: C\n');
  });

  it('keeps a character whose bytes arrive in two chunks', async () => {
    const bytes = new TextEncoder().encode('data: é\n');
    expect(await new Response(rewriteSseLines(stream([bytes.slice(0, 7), bytes.slice(7)]), where, (line) => line)).text()).toBe('data: é\n');
  });

  it('rewrites a last line that has no newline, then appends what the end sends', async () => {
    const out = await new Response(rewriteSseLines(stream(['data: a\ndata: b']), where, (line) => line.toUpperCase(), (send) => { send('\nend'); })).text();
    expect(out).toBe('DATA: A\nDATA: B\nend');
  });

  it('reports a stream that broke, under the name of its caller', async () => {
    const broken = new ReadableStream<Uint8Array>({ start(controller) { controller.error(new Error('cut')); } });
    await expect(new Response(rewriteSseLines(broken, where, (line) => line)).text()).rejects.toThrow('cut');
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: 'cut' }), where);
  });
});

it('regression: an empty stream is reported only after its last line and the diagnostics frame were sent', async () => {
  const sent = vi.spyOn(TransformStreamDefaultController.prototype, 'enqueue');
  const onEmptyStream = vi.fn(() => { expect(sent).toHaveBeenCalledTimes(2); });
  const out = await new Response(instrumentStream(stream([': no newline']), {
    payload: { failovers: [], resolvedModel: 'm', resolvedVendor: 'openrouter', traceId: 't' }, onEmptyStream,
  } as Parameters<typeof instrumentStream>[1])).text();
  expect(onEmptyStream).toHaveBeenCalledTimes(1);
  expect(out).toMatch(/^: no newline[\s\S]*_builderforce/);
});
