// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readWebAgentFlow, watchWebAgentFlow, writeWebAgentFlow, WEB_AGENT_FLOW_KEY } from './webAgentFlowSettings';

const reported = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => reported }));

describe('web Agent Flow settings', () => {
  beforeEach(() => localStorage.clear());

  it('defaults to Auto Flow and keeps one object until the value changes', () => {
    expect(readWebAgentFlow()).toMatchObject({ mode: 'auto' });
    expect(readWebAgentFlow()).toBe(readWebAgentFlow());
  });

  it('writes the normalized policy and tells watchers', () => {
    const seen = vi.fn();
    const w = watchWebAgentFlow(seen);
    writeWebAgentFlow({ mode: 'manual', disabled: ['kimi'], executor: 'dev' });
    expect(seen).toHaveBeenCalled();
    expect(readWebAgentFlow()).toMatchObject({ mode: 'manual', disabled: ['kimi'] });
    w.dispose();
  });

  it('regression: a corrupt stored value reads as the default instead of throwing', () => {
    localStorage.setItem(WEB_AGENT_FLOW_KEY, '{nope');
    expect(readWebAgentFlow()).toMatchObject({ mode: 'auto' });
  });

  it('regression: a refused write (storage door returns false) is reported and watchers are still told', () => {
    reported.mockClear();
    const seen = vi.fn();
    const w = watchWebAgentFlow(seen);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    try {
      writeWebAgentFlow({ mode: 'manual', disabled: [], executor: 'dev' });
    } finally {
      setItem.mockRestore();
    }
    expect(reported).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalled();
    w.dispose();
  });

  it('regression: a read the browser refuses is reported and still reads as the default', async () => {
    reported.mockClear();
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError'); });
    try {
      expect(readWebAgentFlow()).toMatchObject({ mode: 'auto' });
      await vi.waitFor(() => expect(reported).toHaveBeenCalledTimes(1));
    } finally {
      getItem.mockRestore();
    }
  });
});
