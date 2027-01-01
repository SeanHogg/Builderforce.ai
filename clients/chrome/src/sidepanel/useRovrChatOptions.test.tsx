// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ signedIn: false }));
/** One object for the test's life, as the panel's services are. The API never answers: only the account state is under test. */
const services = vi.hoisted(() => ({
  api: { request: () => new Promise(() => undefined) },
  records: { updateChat: () => Promise.resolve() },
  pageEngines: { store: undefined },
  baseUrl: 'https://gw.example',
  reportError: () => undefined,
}));

vi.mock('./usePoolPreference', () => ({ usePoolPreference: () => undefined }));
vi.mock('../i18n/t', () => ({ t: (key: string) => key }));
vi.mock('./hooks', () => ({
  useServices: () => services,
  useSignedIn: () => session.signedIn,
  useSetting: (_read: unknown, initial: unknown) => initial,
  usePinnedModel: () => [null, () => undefined, () => undefined],
  useLoaded: (_load: unknown, initial: unknown) => [initial, () => undefined, false],
}));

import { useRovrChatOptions } from './useRovrChatOptions';

const agentsOf = (onSignIn: () => void) =>
  renderHook(() => useRovrChatOptions(undefined, () => undefined, onSignIn)).result.current.options.agents;

describe('useRovrChatOptions: the account state behind the `/` menu’s agent list', () => {
  beforeEach(() => { session.signedIn = false; });

  it('regression: signed out, the options say so and carry the panel’s sign-in', () => {
    const onSignIn = vi.fn();
    const agents = agentsOf(onSignIn);
    expect(agents?.signedIn).toBe(false);
    agents?.onSignIn?.();
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it('regression: signed in, the options say so', () => {
    session.signedIn = true;
    expect(agentsOf(() => undefined)?.signedIn).toBe(true);
  });

  it('offers no installed agents, no leader choice and no Agent Flow: Rovr’s turns run none of them', () => {
    const agents = agentsOf(() => undefined);
    expect(agents?.installed).toBeUndefined();
    expect(agents?.coordinator).toBeUndefined();
    expect(agents?.flow).toBeUndefined();
    expect(agents?.onFlowChange).toBeUndefined();
  });
});
