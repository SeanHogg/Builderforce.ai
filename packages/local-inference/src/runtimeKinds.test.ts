import { describe, expect, it } from 'vitest';
import {
  LOCAL_RUNTIMES,
  ON_DEVICE_RUNTIME_IDS,
  SERVER_STAMPED_RUNTIME_IDS,
  isOnDeviceRuntimeId,
  isServerStampedRuntimeId,
  normalizeLocalRuntimeId,
  type LocalRuntimeId,
  type OnDeviceRuntimeId,
  type ServerStampedRuntimeId,
} from './runtimes.js';

/** The kinds are read off the registry rows — these hold the registry to what hosts used to restate. */
describe('runtime kinds derived from the registry', () => {
  it('on-device ids are every runtime but the hosted Kimi Code', () => {
    expect([...ON_DEVICE_RUNTIME_IDS].sort()).toEqual(['bfi', 'bfi-serve', 'browser', 'freetoken', 'llamacpp', 'ollama', 'unsloth', 'webllm']);
    expect(isOnDeviceRuntimeId('kimi-code')).toBe(false);
    expect(isOnDeviceRuntimeId('ollama')).toBe(true);
    for (const runtime of LOCAL_RUNTIMES) expect(isOnDeviceRuntimeId(runtime.id)).toBe(runtime.onDevice);
  });

  it('server-stamped ids are the engines the server whitelists for a client result', () => {
    expect([...SERVER_STAMPED_RUNTIME_IDS].sort()).toEqual(['bfi', 'bfi-serve', 'browser', 'webllm']);
    expect(isServerStampedRuntimeId('ollama')).toBe(false);
    expect(isServerStampedRuntimeId('freetoken')).toBe(false);
  });

  it('regression: the retired synapse spelling is not a kind member, only a normalizable legacy id', () => {
    expect(isOnDeviceRuntimeId('synapse')).toBe(false);
    expect(isServerStampedRuntimeId('synapse')).toBe(false);
    expect(normalizeLocalRuntimeId('synapse')).toBe('bfi-serve');
  });

  it('the derived unions are subsets of the one runtime id type', () => {
    const onDevice: OnDeviceRuntimeId = 'webllm';
    const stamped: ServerStampedRuntimeId = 'bfi-serve';
    const all: LocalRuntimeId[] = [onDevice, stamped, 'kimi-code'];
    expect(all).toHaveLength(3);
  });
});
