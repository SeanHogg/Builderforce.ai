import { describe, expect, it } from 'vitest';
import { tenantRoutingRow } from './tenantRoutingRows';

const rowOf = (format: string, architecture?: string | null) =>
  tenantRoutingRow({ slug: 'bot', params: { roles: ['code'] }, promoted: true, artifact: { id: 'a1', format, r2Prefix: 'models/7/a1', traceId: null, architecture } });

describe('tenantRoutingRow: the GGUF family', () => {
  it('regression: a gguf of a family the local engine cannot load is no routing candidate', () => {
    for (const architecture of ['gemma2', 'qwen2', 'Qwen3']) expect(rowOf('gguf', architecture)).toBeNull();
  });

  it('regression: the released CPU families and an unrecorded family still route locally', () => {
    for (const architecture of ['qwen3', 'qwen35', 'llama', 'gemma3', 'phi3', null, undefined]) expect(rowOf('gguf', architecture)?.residency).toBe('local');
  });

  it('regression: the two loadable families with experts route to a device, never to the cloud; deepseek2 and an adapter over them nowhere', () => {
    for (const architecture of ['qwen3moe', 'glm4moe']) {
      expect(rowOf('gguf', architecture)?.residency).toBe('local');
      expect(rowOf('lora-adapter', architecture)).toBeNull();
    }
    expect(rowOf('gguf', 'deepseek2')).toBeNull();
  });

  it('regression: evermind and onnx are never judged by a GGUF family', () => {
    expect(rowOf('evermind', 'text')?.residency).toBe('cloud');
    expect(rowOf('onnx', 'gemma2')?.residency).toBe('local');
  });
});
