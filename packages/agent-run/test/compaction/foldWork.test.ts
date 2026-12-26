import { expect, it } from 'vitest';
import { compactMessages, compactOwnedMessages, maskOldObservations } from '../../src/policy/compaction/compact.js';

const options = { maxTokens: 1_000_000, reserveOutputTokens: 0, maskObservationsAfterTurns: 2 };

it('regression: a fitting fold reads each packed row once and returns its owned array', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ role: i % 2 ? 'tool' : 'assistant', content: 'short' }));
  let reads = 0;
  const packed = new Proxy(rows, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
      return Reflect.get(target, key, receiver);
    },
  });
  const result = await compactOwnedMessages(packed, options);
  expect(reads).toBe(rows.length);
  expect(result.messages).toBe(packed);
  expect(result.compacted).toBe(false);
  const publicResult = await compactMessages(rows, options);
  expect(publicResult.messages).not.toBe(rows);
  expect(publicResult).toEqual(result);
});

it('regression: an old result uses the call that preceded it when a later turn reuses the id', async () => {
  const assistant = (name: string) => ({ role: 'assistant', content: '', tool_calls: [{ id: 'x', function: { name, arguments: '{}' } }] });
  const output = { role: 'tool', tool_call_id: 'x', content: 'a'.repeat(500) };
  const rows = [assistant('first'), output, assistant('second'), assistant('third'), assistant('last'), output];
  const result = await compactMessages(rows, options);
  expect(result.maskedObservations).toBe(1);
  expect(result.messages[1]?.content).toContain('first({})');
  expect(result.messages[5]).toBe(output);
  expect(output.content.length).toBe(500);
  expect(maskOldObservations(rows, 2).messages).toEqual(result.messages);
  expect(result.afterTokens).toBeLessThan(result.beforeTokens);
});
