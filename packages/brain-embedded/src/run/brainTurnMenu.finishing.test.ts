import { describe, expect, it } from 'vitest';
import { initialRunPolicy } from '@builderforce/run-policy';
import type { TurnEnv, TurnMenu } from '@builderforce/agent-run';
import type { BrainToolSpec } from '../streamChatCompletion';
import { makeCell } from '../runStore/runCell';
import type { BrainRunContext } from '../runStore/brainRunContext';
import { brainTurnMenu } from './brainTurnMenu';

// VS Code chats #157440 / #128305: a FINISHING run's record turn and its final no-tools turn are the AGENT's decision
// (`packages/agent-run` policy/guards/forced, covered by its forcedTurns / finishingKernel tests). What the Brain owes is to advertise a
// forced turn exactly as the agent decided it — the brief on the tail, the final turn marked FINAL — and never to trim it.

const spec = (name: string): BrainToolSpec => ({ type: 'function', function: { name, description: '', parameters: { type: 'object', properties: {} } } }) as BrainToolSpec;
const SELECTED = ['read_file', 'search_code', 'edit_file', 'write_file', 'ask_user'].map(spec);

function stalledRun(): BrainRunContext {
  return {
    c: makeCell(),
    canAskUser: true,
    metadata: { mode: 'work' },
    userRequest: 'Review the PRD and create tickets for the open items, then fix the first one',
    usedTools: new Set<string>(),
    policy: { ...initialRunPolicy({ startPhase: 'code' }), codeTurns: 40 },
  } as unknown as BrainRunContext;
}

const envAt = (step: number, forced?: TurnMenu): TurnEnv =>
  ({ step, select: async () => SELECTED, progress: {}, cache: {}, ...(forced ? { forced } : {}) }) as unknown as TurnEnv;
const names = (tools: readonly unknown[] | undefined) => (tools ?? []).map((t) => (t as BrainToolSpec).function.name);

describe('regression: chats #157440 / #128305 — the Brain advertises the agent\'s forced turn as decided', () => {
  it('control: an unforced turn offers the agent\'s selection', async () => {
    const menu = await brainTurnMenu(stalledRun(), envAt(41), SELECTED.length);
    expect(names(menu?.tools)).toEqual(names(SELECTED));
  });

  it('a forced record turn is returned as is: its obligation tools and brief tail, nothing trimmed', async () => {
    const forced = { tools: ['builtin_tasks_create', 'builtin_tasks_update'].map(spec), tail: ['FINISH BRIEF'] } as unknown as TurnMenu;
    const menu = await brainTurnMenu(stalledRun(), envAt(41, forced), SELECTED.length);
    expect(menu).toBe(forced);
  });

  it('a finishing run\'s final no-tools turn stays FINAL', async () => {
    const forced = { tools: [], final: true, tail: ['REPORT NOW'] } as unknown as TurnMenu;
    const menu = await brainTurnMenu(stalledRun(), envAt(42, forced), SELECTED.length);
    expect(menu).toBe(forced);
    expect(menu && 'final' in menu ? menu.final : undefined).toBe(true);
  });
});
