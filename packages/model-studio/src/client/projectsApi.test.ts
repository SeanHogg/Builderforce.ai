import { describe, expect, it, vi } from 'vitest';
import { StudioError } from '../studioError';
import { createModelStudioClient } from './index';
import { isKeepAliveFrame } from './trainingApi';
import type { StudioRequestInit, StudioTransport } from './transport';

function clientAnswering(stream: Response) {
  const transport = {
    json: vi.fn(),
    text: vi.fn(),
    stream: vi.fn(async (_path: string, _init?: StudioRequestInit) => stream),
    reportError: vi.fn((_what: string, _error: unknown) => undefined),
  };
  const client = createModelStudioClient({ transport: transport as unknown as StudioTransport, filenameFromResponse: (_res, fallback) => fallback });
  return { transport, client };
}

describe('fetchProjectBlueprint', () => {
  it('reads the project blueprint route over the host transport, 404 declared expected', async () => {
    const blueprint = { projectId: '7', services: [] };
    const { transport, client } = clientAnswering(Response.json({ blueprint }));
    expect(await client.fetchProjectBlueprint(7)).toEqual(blueprint);
    expect(transport.stream.mock.calls[0]![0]).toBe('/api/projects/7/blueprint');
    expect(transport.stream.mock.calls[0]![1]).toEqual({ expectedErrors: [404] });
  });

  it('answers null when no detection has run yet', async () => {
    const { client } = clientAnswering(Response.json({ blueprint: null }));
    expect(await client.fetchProjectBlueprint('7')).toBeNull();
  });

  it('answers null on a 404: there is none', async () => {
    const { client } = clientAnswering(new Response('', { status: 404 }));
    expect(await client.fetchProjectBlueprint(7)).toBeNull();
  });

  it('throws a coded StudioError on any other failure: could not read it is not there is none', async () => {
    const { client } = clientAnswering(new Response('', { status: 500 }));
    const error = await client.fetchProjectBlueprint(7).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect((error as StudioError).code).toBe('projectBlueprintFailed');
    expect((error as StudioError).detail).toBe(500);
  });

  it('reads nothing for a project with no id', async () => {
    const { transport, client } = clientAnswering(Response.json({ blueprint: null }));
    expect(await client.fetchProjectBlueprint('')).toBeNull();
    expect(transport.stream).not.toHaveBeenCalled();
  });
});

describe('streamTrainingLogs frames', () => {
  function sse(...frames: string[]): Response {
    return new Response(frames.map((data) => `data: ${data}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }

  it('tells empty and keep-alive frames apart from data', () => {
    expect(isKeepAliveFrame('')).toBe(true);
    expect(isKeepAliveFrame('  ')).toBe(true);
    expect(isKeepAliveFrame('keep-alive')).toBe(true);
    expect(isKeepAliveFrame('{"epoch":1}')).toBe(false);
  });

  it('regression: a frame that is neither empty nor keep-alive and does not parse is REPORTED, not dropped silently (L8)', async () => {
    const { transport, client } = clientAnswering(sse('{"epoch":1}', 'keep-alive', '{"epoch":'));
    const onLog = vi.fn();
    await client.streamTrainingLogs('job-1', onLog);
    expect(onLog).toHaveBeenCalledTimes(1);
    expect(transport.reportError).toHaveBeenCalledTimes(1);
    expect(transport.reportError.mock.calls[0]![0]).toContain('job-1');
  });

  it('regression: keep-alive frames are skipped without a report', async () => {
    const { transport, client } = clientAnswering(sse('keep-alive', '{"epoch":2}'));
    const onLog = vi.fn();
    await client.streamTrainingLogs('job-2', onLog);
    expect(onLog).toHaveBeenCalledTimes(1);
    expect(transport.reportError).not.toHaveBeenCalled();
  });
});
