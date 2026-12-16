import { beforeEach, describe, expect, it, vi } from 'vitest';

// `vi.mock` factories are hoisted above every import, so the spies they hand out are hoisted with them.
const { startRun, stopBeforeStart, continueOnSettle } = vi.hoisted(() => ({
  startRun: vi.fn(async () => undefined),
  stopBeforeStart: vi.fn(async () => ({ id: 9, role: 'assistant', content: 'Stopped.' })),
  continueOnSettle: vi.fn(),
}));
vi.mock('./brainRunStore', () => ({ startRun, stopBeforeStart }));
vi.mock('./runStore/continueChat', () => ({ continueOnSettle }));
let driver: unknown = null;
vi.mock('./runDriver', () => ({ getRunDriver: () => driver }));

import { bindConversationContinuation, launchConversationRun, type ConversationLaunchPorts } from './launchConversationRun';
import type { BrainRunRequest } from './brainRunStore';

const REQUEST = { entryPoint: 'rovr', resolvedSystemPrompt: 'sys', runId: 'r-1' } as unknown as BrainRunRequest;
const persistence = {} as ConversationLaunchPorts['persistence'];

function ports(overrides: Partial<ConversationLaunchPorts> = {}): ConversationLaunchPorts & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    persistence,
    cancelled: () => false,
    refused: (message) => log.push(`refused:${message}`),
    stoppedBeforeStart: () => log.push('stopped'),
    starting: () => log.push('starting'),
    bindContinuation: (id) => log.push(`bind:${id}`),
    ...overrides,
  };
}

beforeEach(() => {
  startRun.mockClear();
  stopBeforeStart.mockClear();
  continueOnSettle.mockClear();
  driver = null;
});

describe('launchConversationRun', () => {
  it("lays the host's run-time parts over the request, binds the chat's continuation, then starts the run", async () => {
    const p = ports({ prepareRun: async () => ({ resolvedSystemPrompt: 'rovr prompt' }) });
    await launchConversationRun(7, REQUEST, p);
    expect(p.log).toEqual(['starting', 'bind:7']);
    expect(startRun).toHaveBeenCalledWith(7, expect.objectContaining({ entryPoint: 'rovr', resolvedSystemPrompt: 'rovr prompt' }));
  });

  it('regression: a refused prepareRun shows its message and starts nothing', async () => {
    const p = ports({ prepareRun: async () => { throw new Error('No project.'); } });
    await launchConversationRun(7, REQUEST, p);
    expect(p.log).toEqual(['refused:No project.']);
    expect(startRun).not.toHaveBeenCalled();
    const q = ports({ prepareRun: async () => { throw 'odd'; } });
    await launchConversationRun(7, REQUEST, q);
    expect(q.log).toEqual(['refused:Could not start the run.']);
  });

  it('regression: a Stop pressed while the run got ready writes the stopped answer under the prepared run id, and starts nothing', async () => {
    const p = ports({ prepareRun: async () => ({ runId: 'prepared' }), cancelled: () => true });
    await launchConversationRun(7, REQUEST, p);
    expect(stopBeforeStart).toHaveBeenCalledWith(7, 7, persistence, undefined, 'prepared');
    expect(p.log).toEqual(['stopped']);
    expect(startRun).not.toHaveBeenCalled();
  });

  it('a session-keyed conversation skips prepareRun and the continuation', async () => {
    const prepareRun = vi.fn(async () => ({}));
    const p = ports({ prepareRun });
    await launchConversationRun('canvas:1', REQUEST, p);
    expect(prepareRun).not.toHaveBeenCalled();
    expect(p.log).toEqual(['starting']);
    expect(startRun).toHaveBeenCalledWith('canvas:1', expect.objectContaining({ entryPoint: 'rovr' }));
  });
});

describe('bindConversationContinuation', () => {
  it("binds the chat, reading the conversation's newest ports when it is used", async () => {
    let latest = { persistence, prepareRun: async () => ({ runId: 'first' }) as Partial<BrainRunRequest> };
    const binding = bindConversationContinuation(3, () => latest);
    expect(continueOnSettle).toHaveBeenCalledWith(3, binding);
    latest = { persistence, prepareRun: async () => ({ runId: 'second' }) };
    expect(await binding!.prepareRun!(3)).toEqual({ runId: 'second' });
  });

  it('binds nothing when the run executes elsewhere (a host-driven run)', () => {
    driver = {};
    expect(bindConversationContinuation(3, () => ({ persistence }))).toBeUndefined();
    expect(continueOnSettle).not.toHaveBeenCalled();
  });
});
