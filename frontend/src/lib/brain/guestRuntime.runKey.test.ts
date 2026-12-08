import { describe, expect, it, vi } from 'vitest';

vi.mock('./runtime', () => ({ lazyLocalFirstStream: () => async () => undefined }));
vi.mock('../auth', () => ({ AUTH_API_URL: 'http://api.test' }));
vi.mock('../builderforceApi', () => ({ parseLlmError: async () => new Error('x') }));
vi.mock('../guestLimit', () => ({ guestLimitRefusal: () => null, noteGuestLimit: () => undefined }));
vi.mock('../modality', () => ({ getModality: () => ({ brainSystemPrompt: '' }) }));
vi.mock('../guestChatApi', () => ({ getStoredGuestToken: () => null, clearGuestToken: () => undefined }));
vi.mock('../guestRoomApi', () => ({
  getActiveGuestRoom: () => null,
  getGuestDisplayName: () => '',
  fetchGuestRoomMessages: async () => null,
  appendGuestRoomMessages: async () => null,
  fetchGuestRoomState: async () => null,
  renameGuestRoom: async () => undefined,
  ensureGuestToken: async () => null,
}));
vi.mock('../errors/transportFailure', () => ({ fetchWithTransportReport: async () => new Response() }));

import { guestBrainConfig } from './guestRuntime';

describe('guest persistence with a string run key', () => {
  it('regression: getMessages for a canvas-session key reads no guest chat rows', async () => {
    expect(await guestBrainConfig.persistence.getMessages('canvas-session-1')).toEqual([]);
  });

  it('regression: sendMessages for a canvas-session key refuses rather than writing a bogus key', async () => {
    await expect(
      guestBrainConfig.persistence.sendMessages('canvas-session-1', [{ role: 'user', content: 'hi' }]),
    ).rejects.toThrow(/No such guest chat/);
  });
});
