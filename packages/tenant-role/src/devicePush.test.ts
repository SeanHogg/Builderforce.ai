import { describe, expect, it } from 'vitest';
import { createDevicePushGate } from './devicePush';

describe('createDevicePushGate', () => {
  it('maps the role to what it may push', () => {
    const gate = createDevicePushGate();
    expect(gate({ token: 't', role: 'owner' }).scope).toBe('all');
    expect(gate({ token: 't', role: 'contributor' }).scope).toBe('boards');
    expect(gate({ token: 't', role: 'viewer' }).scope).toBe('none');
    expect(gate({ token: null, role: undefined }).scope).toBe('all');
  });

  it('steps down one scope per refusal, for that token only', () => {
    const gate = createDevicePushGate();
    gate({ token: 't', role: 'developer' }).refused();
    expect(gate({ token: 't', role: 'developer' }).scope).toBe('boards');
    gate({ token: 't', role: 'developer' }).refused();
    expect(gate({ token: 't', role: 'developer' }).scope).toBe('none');
    expect(gate({ token: 'u', role: 'developer' }).scope).toBe('all');
  });
});
