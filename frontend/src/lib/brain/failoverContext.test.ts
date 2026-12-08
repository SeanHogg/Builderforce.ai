import { beforeEach, describe, expect, it } from 'vitest';
import { createModelFallbackChannel } from '@seanhogg/builderforce-brain-embedded';
import { resetWebFailoverContext, setWebFailoverContext, webFailoverPolicy } from './failoverContext';

const surface = { byo: { models: [{ id: 'openai/a' }, { id: 'openai/b' }] } } as never;

describe('webFailoverPolicy', () => {
  beforeEach(() => resetWebFailoverContext());

  it('regression: a BYO pool answers across the person\'s accounts only when they opted in', async () => {
    setWebFailoverContext(surface, { autoSelectOnFailover: false, failoverModels: [] });
    expect((await webFailoverPolicy({ routingMode: 'byo_pool' })).mode).toBe('none');
    setWebFailoverContext(surface, { autoSelectOnFailover: true, failoverModels: [] });
    const policy = await webFailoverPolicy({ routingMode: 'byo_pool' });
    expect(policy).toMatchObject({ mode: 'auto-select', notify: true });
    expect(policy.candidates).toEqual(['openai/a', 'openai/b']);
  });

  it('regression: a platform-funded pick fails over inside the gateway pool, silently', async () => {
    setWebFailoverContext(surface, { autoSelectOnFailover: true, failoverModels: ['x/y'] });
    expect(await webFailoverPolicy({ model: undefined })).toMatchObject({ mode: 'internal', notify: false });
  });
});

describe('regression: the web fallback channel shows only what the policy says to notify', () => {
  it('records a silent failover instead of showing it, and shows a notified one', () => {
    const recorded: string[] = [];
    const channel = createModelFallbackChannel({ recordSilent: (e) => { recorded.push(e.from); } });
    channel.report({ from: 'a', reason: '503', notify: false });
    expect(channel.latest()).toBeNull();
    expect(recorded).toEqual(['a']);
    channel.report({ from: 'b', to: 'c', reason: '503', code: 'FAILED_OVER', notify: true });
    expect(channel.latest()?.from).toBe('b');
  });
});
