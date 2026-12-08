import { describe, expect, it } from 'vitest';
import { rootGate } from './signedOutGate';

const base = { signedIn: true, hasToken: false, localRoute: false, tokenFailed: false };

describe("rootGate: a parked workspace is its own state, not 'connect-failed'", () => {
  it("regression: signed in, no token, workspace parked → workspace-parked, not a connectivity failure", () => {
    expect(rootGate({ ...base, tokenFailed: true, workspaceParked: true })).toBe('workspace-parked');
  });
  it("shows the parked state at once, without waiting for a failed mint", () => {
    expect(rootGate({ ...base, workspaceParked: true })).toBe('workspace-parked');
  });
  it("a token (or a local route) still renders the surface", () => {
    expect(rootGate({ ...base, hasToken: true, workspaceParked: true })).toBe('ready');
    expect(rootGate({ ...base, localRoute: true, workspaceParked: true })).toBe('ready');
  });
  it("signed out is never walled, parked or not", () => {
    expect(rootGate({ ...base, signedIn: false, workspaceParked: true })).toBe('ready');
  });
  it("regression: without a park the old states are unchanged", () => {
    expect(rootGate(base)).toBe('connecting');
    expect(rootGate({ ...base, tokenFailed: true })).toBe('connect-failed');
    expect(rootGate({ ...base, tokenFailed: true, workspaceParked: false })).toBe('connect-failed');
  });
});
