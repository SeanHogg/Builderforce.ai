// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatModelOptions } from '@seanhogg/builderforce-brain-embedded';

vi.mock('@/lib/reportError', () => ({ recordedFailure: () => () => undefined }));
vi.mock('@/lib/workforce/tabWorkforces', () => ({ subscribeWorkforces: () => () => undefined }));
vi.mock('@/lib/workforce/publishWorkforceRuns', () => ({ publishedWorkforceFor: () => undefined }));

const { useWebAgentsTab } = await import('./useWebAgentsTab');
const { webFlowFactsOf } = await import('@/lib/agentFlow/webFlowFacts');

const OPTIONS: ChatModelOptions = {
  local: [{ id: 'local/bfi/a', label: 'A', runtime: 'BFI' }, { id: 'local/kimi-code/k', label: 'K', runtime: 'Kimi Code' }],
  byo: [{ id: 'claude-sonnet-5-5', vendor: 'anthropic' }],
  free: [],
  plan: [],
  paid: [],
};

afterEach(() => localStorage.clear());

describe('useWebAgentsTab', () => {
  it('regression: a surface that omits signedIn is SIGNED OUT: no Agents tab data, and its session reads signed out', () => {
    const { result } = renderHook(() => useWebAgentsTab({ modelOptions: OPTIONS, agentSessionId: 'tab-guest' }));
    expect(result.current).toBeUndefined();
    expect(webFlowFactsOf('tab-guest').tier).toBe('signedOut');
  });

  it('regression: a signed-in composer notes ITS facts under its session: the tier, the own-account ids (the shared derivation) and the device models', () => {
    const { result } = renderHook(() => useWebAgentsTab({ signedIn: true, modelOptions: OPTIONS, modelIdentity: { product: 'pro', canChoose: true }, agentSessionId: 'tab-paid' }));
    expect(result.current).toMatchObject({ installed: [], flow: expect.any(Object), onFlowChange: expect.any(Function) });
    const facts = webFlowFactsOf('tab-paid');
    expect(facts.tier).toBe('paid');
    expect([...facts.byoIds]).toEqual(['claude-sonnet-5-5']);
    // The hosted login runtime (Kimi Code) is `local/...` in grammar but leaves the device: it is not an on-device model.
    expect(facts.localModels).toEqual(['local/bfi/a']);
  });

  it('regression: the facts are noted after mount (not while rendering), removed on unmount, and a session id change removes the old entry', () => {
    const { rerender, unmount } = renderHook(
      ({ session }) => useWebAgentsTab({ signedIn: true, modelOptions: OPTIONS, modelIdentity: { product: 'pro', canChoose: true }, agentSessionId: session }),
      { initialProps: { session: 'tab-one' } },
    );
    expect(webFlowFactsOf('tab-one').tier).toBe('paid');
    rerender({ session: 'tab-two' });
    expect(webFlowFactsOf('tab-one').tier).toBe('signedOut');
    expect(webFlowFactsOf('tab-two').tier).toBe('paid');
    unmount();
    expect(webFlowFactsOf('tab-two').tier).toBe('signedOut');
  });

  it('regression: two composers do not overwrite each other, and a composer going away forgets only its own session', () => {
    const a = renderHook(() => useWebAgentsTab({ signedIn: true, modelOptions: OPTIONS, modelIdentity: { product: 'pro', canChoose: true }, agentSessionId: 'tab-a' }));
    renderHook(() => useWebAgentsTab({ signedIn: false, modelOptions: OPTIONS, agentSessionId: 'tab-b' }));
    expect(webFlowFactsOf('tab-a').tier).toBe('paid');
    expect(webFlowFactsOf('tab-b').tier).toBe('signedOut');
    a.unmount();
    expect(webFlowFactsOf('tab-a').tier).toBe('signedOut');
  });

  it('regression: a signed-in composer with no session (the Brain panel) offers no roster and no Flow switch, because its turns run no Agent Flow', () => {
    const { result, rerender } = renderHook(
      ({ session }: { session?: string }) => useWebAgentsTab({ signedIn: true, modelOptions: OPTIONS, modelIdentity: { product: 'pro', canChoose: true }, agentSessionId: session }),
      { initialProps: {} as { session?: string } },
    );
    expect(result.current).toBeUndefined();
    rerender({ session: 'tab-canvas' });
    expect(result.current).toMatchObject({ installed: [], flow: expect.any(Object), onFlowChange: expect.any(Function) });
  });

  it('regression: the Agent Flow policy is read and written through the flowSettings port', () => {
    const { result } = renderHook(() => useWebAgentsTab({ signedIn: true, modelOptions: OPTIONS, agentSessionId: 'tab-policy' }));
    result.current!.onFlowChange!({ mode: 'manual', disabled: ['x'] });
    expect(JSON.parse(localStorage.getItem('builderforce.agentFlow')!)).toMatchObject({ mode: 'manual', disabled: ['x'] });
  });
});
