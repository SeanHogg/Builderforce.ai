/** A routed call's target is read through THE shared argument rule (`parseToolArgs`), not a private parse. */
import { describe, expect, it } from 'vitest';
import type { ChatCompletionMessage } from '../streamChatCompletion';
import { conversationPinnedTools } from './conversationPins';

const routed = (id: string, args: string) => ({ id, type: 'function' as const, function: { name: 'builtin_tools_invoke', arguments: args } });
const CATALOG = ['builtin_kanban_signoff', 'builtin_tasks_list', 'builtin_tools_invoke'];

describe('conversationPinnedTools routed-call arguments', () => {
  it('regression: malformed or non-object router args pin nothing, and the scan still pins the valid routed call', () => {
    const convo: ChatCompletionMessage[] = [
      { role: 'user', content: 'go' },
      { role: 'assistant', content: '', tool_calls: [routed('a', '{"name": "kanban.sig'), routed('b', 'null'), routed('c', JSON.stringify({ name: 'tasks.list' }))] },
      { role: 'user', content: 'again' },
    ];
    expect(conversationPinnedTools(convo, CATALOG)).toEqual(['builtin_tasks_list']);
  });
});
