import { describe, expect, it } from 'vitest';
import { tenantRoutingRow } from './tenantRoutingRows';

const rowOf = (format: string, architecture?: string | null) =>
  tenantRoutingRow({ slug: 'bot', params: { roles: ['code'] }, promoted: true, artifact: { id: 'a1', format, r2Prefix: 'models/7/a1', traceId: null, architecture } });

describe('tenantRoutingRow: the GGUF family', () => {
  it('regression: a gguf of a family the local engine cannot load is no routing candidate', () => {
    for (const architecture of ['llama', 'qwen35', 'Qwen3']) expect(rowOf('gguf', architecture)).toBeNull();
  });

  it('regression: qwen3 and an unrecorded family still route locally', () => {
    for (const architecture of ['qwen3', null, undefined]) expect(rowOf('gguf', architecture)?.residency).toBe('local');
  });

  it('regression: evermind and onnx are never judged by a GGUF family', () => {
    expect(rowOf('evermind', 'text')?.residency).toBe('cloud');
    expect(rowOf('onnx', 'llama')?.residency).toBe('local');
  });
});
