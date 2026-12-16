import { describe, expect, it } from 'vitest';
import { answer, runOn, script, toolSpec } from '../test/engineKit';
import { resolveRunConfirm } from '../runStore/runControl';

/**
 * AE-G089 (the approval window): the model's calls of a turn are all REQUESTED - told to the host through `onToolsRequested` - before
 * the first approval card is raised, so a host can claim a spawn's writer before a reviewer asked beside it is approved first.
 */
describe('the turn\'s calls are requested before any is approved', () => {
  it('regression: every call is requested before the first confirm card, and the declined call is abandoned', async () => {
    const key = 9471;
    const events: string[] = [];
    await runOn(key, () => ({
      userTurn: 'spawn a writer and a reviewer',
      tools: [toolSpec('spawn_agent'), toolSpec('review_it')],
      runTool: async () => ({ ok: true }),
      onToolsRequested: (calls) => { events.push(`requested:${calls.map((call) => call.name).join(',')}`); },
      onToolAbandoned: (call) => { events.push(`abandoned:${call.name}`); },
      // The writer's card is declined, the reviewer's approved; each card is answered as it is raised.
      needsConfirm: ({ name }) => {
        events.push(`confirm:${name}`);
        queueMicrotask(() => resolveRunConfirm(key, name !== 'spawn_agent'));
        return true;
      },
      stream: script([
        () => ({
          text: '', finishReason: 'tool_calls', resolvedModel: 'm', usage: { prompt: 10, completion: 4 },
          toolCalls: [{ id: 'a', name: 'spawn_agent', args: '{"role":"code"}' }, { id: 'b', name: 'review_it', args: '{}' }],
        }),
        answer('done'),
      ]),
    }));
    expect(events).toEqual(['requested:spawn_agent,review_it', 'confirm:spawn_agent', 'abandoned:spawn_agent', 'confirm:review_it']);
  });
});
