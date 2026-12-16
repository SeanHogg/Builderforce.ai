/**
 * The cloud model seam's reading of a row with NO content: the ONE `toRunRow` reads it as the empty text, as every other surface
 * hands its transport (the `content: null` case is pinned in `transportProxy.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import type { ModelRequest, ModelTransport } from '@builderforce/agent-run';
import { runProxyOf } from './transportProxy';

const TOOL_CALL = { id: 'c0', type: 'function', function: { name: 'list_files', arguments: '{}' } };

const askedOf = async (messages: Record<string, unknown>[]): Promise<ModelRequest> => {
  const asked: ModelRequest[] = [];
  const transport: ModelTransport = { complete: async (request) => { asked.push(request); return { content: 'ok' }; } };
  await runProxyOf(transport, () => { throw new Error('unused'); }).complete({ messages } as never);
  return asked[0]!;
};

describe('the cloud run model seam: a row with no content', () => {
  it('an assistant row with no content key at all (it only calls tools) reaches the transport as the empty text', async () => {
    const asked = await askedOf([{ role: 'assistant', tool_calls: [TOOL_CALL] }]);
    expect(asked.messages[0]).toEqual({ role: 'assistant', content: '', toolCalls: [{ id: 'c0', name: 'list_files', arguments: '{}' }] });
  });

  it('an assistant row whose content is the empty text stays the empty text', async () => {
    const asked = await askedOf([{ role: 'assistant', content: '', tool_calls: [TOOL_CALL] }]);
    expect(asked.messages[0]!.content).toBe('');
  });
});
