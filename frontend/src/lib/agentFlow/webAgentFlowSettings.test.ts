// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readWebAgentFlow, watchWebAgentFlow, writeWebAgentFlow, WEB_AGENT_FLOW_KEY } from './webAgentFlowSettings';

vi.mock('@/lib/reportError', () => ({ recordedFailure: () => () => undefined }));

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
});
