/**
 * The Brain's tool-schema sizes moved onto the agent's per-schema count (`jsonListChars` / `toolsTokensOf`): each gives exactly the
 * value its whole-list `JSON.stringify(tools)` gave before.
 */
import { describe, expect, it } from 'vitest';
import { defaultEstimateTokens } from '@seanhogg/builderforce-memory/handoff';
import { estimateTokensFromChars, profileWorkload } from '@builderforce/workload';
import type { ChatCompletionMessage } from './streamChatCompletion';
import { localFirstWorkload } from './localFirstTransport';
import { localTurnFeatures } from './localSuccess/turnFeatures';
import { toolSchemaTokens } from './windowFit/packForModel';

const schema = (i: number) => ({ type: 'function', function: { name: `tool_${i}`, description: `Tool number ${i}`, parameters: { type: 'object', properties: { a: { type: 'string' } } } } });
const toolLists: Array<unknown[] | undefined> = [undefined, [], [schema(0)], Array.from({ length: 9 }, (_, i) => schema(i)), [schema(4), schema(2)]];
const messages: ChatCompletionMessage[] = [
  { role: 'system', content: 'you are helpful' },
  { role: 'user', content: 'refactor src/parser.ts' },
  { role: 'assistant', content: 'reading it' },
  { role: 'user', content: 'and add tests' },
];

describe('tool schema sizes (regression: same value as before)', () => {
  it('localFirstWorkload sizes the call as JSON.stringify(messages) + JSON.stringify(tools) did', () => {
    for (const tools of toolLists) {
      const before = profileWorkload({
        role: 'code',
        hasTools: (tools?.length ?? 0) > 0,
        inputTokens: estimateTokensFromChars(JSON.stringify(messages).length + (tools ? JSON.stringify(tools).length : 0)),
        maxOutputTokens: 512,
      });
      expect(localFirstWorkload({ messages, ...(tools ? { tools } : {}), role: 'code', maxTokens: 512 })).toEqual(before);
    }
  });

  it("localTurnFeatures' context tokens count the tools as JSON.stringify(tools).length did", () => {
    const contentChars = messages.reduce((n, m) => n + (m.content as string).length, 0);
    const promptTokens = estimateTokensFromChars('and add tests'.length);
    for (const tools of toolLists) {
      const toolChars = tools?.length ? JSON.stringify(tools).length : 0;
      const f = localTurnFeatures({ messages, ...(tools ? { tools } : {}) }, 8_192);
      expect(f.contextTokens).toBe(Math.max(0, estimateTokensFromChars(contentChars + toolChars) - promptTokens));
    }
  });

  it("the window fit's toolSchemaTokens is what run-policy's retired toolSchemaTokens(tools, defaultEstimateTokens) gave", () => {
    // The retired helper's formula, verbatim: estimate(JSON.stringify(schemas)) for a non-empty list, else 0.
    const retired = (schemas: readonly unknown[] | undefined) => (schemas && schemas.length > 0 ? defaultEstimateTokens(JSON.stringify(schemas)) : 0);
    for (const tools of toolLists) expect(toolSchemaTokens(tools)).toBe(retired(tools));
  });
});
