/** The browser worker's tool loop reads call arguments through THE shared rule (`parseToolArgs`), not a private copy. */
import { describe, expect, it, vi } from 'vitest';
import { runWithTools, type BrowserToolHost, type ModelTurn } from './toolLoop';

describe('runWithTools arguments', () => {
  it('regression: malformed, array and empty arguments reach the tool as {} and the loop continues to the answer', async () => {
    const execute = vi.fn(async () => ({ ok: true }));
    const host: BrowserToolHost = { schemas: () => [], execute };
    const replies: ModelTurn[] = [
      { toolCalls: [{ id: 'a', name: 't', arguments: '{"cut off' }, { id: 'b', name: 't', arguments: '[1,2]' }, { id: 'c', name: 't', arguments: '' }] },
      { content: 'answered' },
    ];
    expect(await runWithTools(async () => replies.shift()!, host, 'm', 'p')).toBe('answered');
    expect(execute.mock.calls).toEqual([['t', {}], ['t', {}], ['t', {}]]);
  });
});
