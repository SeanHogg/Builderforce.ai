import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { InferenceMode } from '@builderforce/local-first';
import type { PlatformPolicySnapshot } from '@builderforce/local-first';

/**
 * The webview's fetch and WebSocket are not the host's. These tests call the installed
 * globals, so deleting the gate (the fetch patch or the WebSocket subclass) makes them fail.
 */

type Listener = (event: { data: unknown }) => void;

let listeners: Listener[];
let nativeFetch: ReturnType<typeof vi.fn>;

class NativeSocket {
  static instances: NativeSocket[] = [];
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    NativeSocket.instances.push(this);
  }
}

beforeEach(() => {
  vi.resetModules();
  listeners = [];
  NativeSocket.instances = [];
  nativeFetch = vi.fn(async () => new Response('ok', { status: 200 }));
  const stub = {
    addEventListener: (type: string, cb: Listener) => {
      if (type === 'message') listeners.push(cb);
    },
    removeEventListener: () => {},
  };
  (globalThis as Record<string, unknown>).window = stub;
  (globalThis as Record<string, unknown>).addEventListener = stub.addEventListener;
  (globalThis as Record<string, unknown>).acquireVsCodeApi = () => ({
    postMessage: () => {},
    getState: () => undefined,
    setState: () => {},
  });
  globalThis.fetch = nativeFetch as unknown as typeof fetch;
  (globalThis as Record<string, unknown>).WebSocket = NativeSocket;
});

function fromHost(frame: Record<string, unknown>): void {
  for (const listener of listeners) listener({ data: frame });
}

/** The class identity differs across the reset module graph; the denial itself does not. */
async function expectDenied(pending: Promise<unknown>, capability: string): Promise<void> {
  await expect(pending).rejects.toMatchObject({
    name: 'PlatformAccessDenied',
    code: 'PLATFORM_ACCESS_DENIED',
    message: `platform_${capability.replaceAll('-', '_')}_disabled`,
  });
}

async function install(): Promise<void> {
  const mod = await import('./platformPolicy');
  mod.installWebviewPlatformPolicy();
}

// The first case pays the cold import of the bridge graph (~1.7 s alone), which passes the 5 s default under a parallel full run.
describe('webview platform gate', { timeout: 20_000 }, () => {
  const HYBRID = { gatewayInference: true, connectedFeatures: true, synchronize: false };

  it('applies the shared policy beneath a custom mount and preserves an allowed Request', async () => {
    await install();
    const baseUrl = 'https://corp.example/proxy/bf';
    fromHost({ type: 'platform.policy', inferenceMode: 'local-only', baseUrl });
    const request = new Request(`${baseUrl}/api/brain/stream`, {
      method: 'POST', body: 'message', headers: { 'content-type': 'text/plain' },
    });
    await expectDenied(fetch(request), 'gateway-inference');
    expect(() => new WebSocket('wss://corp.example/proxy/bf/api/meetings/rooms/room/ws')).toThrow();
    expect(nativeFetch).not.toHaveBeenCalled();
    fromHost({ type: 'platform.policy', inferenceMode: 'hybrid', platformPolicy: HYBRID, baseUrl });
    await fetch(request);
    expect(nativeFetch).toHaveBeenCalledWith(request, { redirect: 'error' });
  });

  it('before the host names a mode (Local only): refuses inference and content, lets ordinary data through', async () => {
    await install();

    await expectDenied(fetch('https://api.builderforce.ai/llm/chat/completions', { method: 'POST' }), 'gateway-inference');
    await expectDenied(fetch('https://api.builderforce.ai/api/brain/chats/3/messages'), 'connected-feature');
    expect(() => new WebSocket('wss://api.builderforce.ai/api/meetings/rooms/room/ws')).toThrow(/platform_connected_feature_disabled/);
    expect(NativeSocket.instances).toHaveLength(0);
    expect(nativeFetch).not.toHaveBeenCalled();

    const ordinary = await fetch('https://api.builderforce.ai/api/brain/chats');
    expect(ordinary.status).toBe(200);
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(nativeFetch.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
  });

  it("signed-in Hybrid with sync off: a run's writes, transcript and stream go — the web's answer for the same URL", async () => {
    await install();
    fromHost({
      type: 'platform.policy',
      platformPolicy: HYBRID,
      inferenceMode: 'hybrid',
      baseUrl: 'https://corp.example/gateway',
      webUrl: 'https://web.corp.example',
    });

    // 2026.10.57 refused this write as `synchronize` (a strict per-capability check).
    await fetch('https://corp.example/api/brain/chats', { method: 'POST' });
    await fetch('https://api.builderforce.ai/api/projects/11/tickets', { method: 'POST' });
    await fetch('https://api.builderforce.ai/api/brain/chats/3/messages', { method: 'POST' });
    await fetch('https://api.builderforce.ai/api/brain/stream', { method: 'POST' });
    expect(nativeFetch).toHaveBeenCalledTimes(4);
    expect(() => new WebSocket('wss://api.builderforce.ai/api/meetings/rooms/room/ws')).not.toThrow();
    expect(NativeSocket.instances).toHaveLength(1);

    // The named sync transport still answers to the sync switch.
    await expectDenied(fetch('https://api.builderforce.ai/api/sync/v1/push', { method: 'POST' }), 'synchronize');
    expect(nativeFetch).toHaveBeenCalledTimes(4);
  });

  it('applies the snapshot and mode carried on init', async () => {
    await install();
    fromHost({
      type: 'init',
      platformPolicy: HYBRID,
      inferenceMode: 'hybrid',
      baseUrl: 'https://builderforce.ai/gateway',
      token: null,
    });
    await fetch('https://builderforce.ai/api/brain/chats/3/messages', { method: 'POST' });
    expect(nativeFetch).toHaveBeenCalledTimes(1);
  });

  it('does not let a connected-feature grant open the gateway', async () => {
    await install();
    fromHost({
      type: 'platform.policy',
      platformPolicy: { connectedFeatures: true, gatewayInference: false },
      inferenceMode: 'hybrid',
      baseUrl: 'https://builderforce.ai',
    });
    await expectDenied(fetch('https://api.builderforce.ai/llm/chat/completions', { method: 'POST' }), 'gateway-inference');
    expect(nativeFetch).not.toHaveBeenCalled();
  });

  it('leaves a non-platform call alone while the platform is denied', async () => {
    await install();
    await fetch('http://127.0.0.1:11434/api/tags');
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(() => new WebSocket('ws://127.0.0.1:9')).not.toThrow();
    expect(NativeSocket.instances).toHaveLength(1);
  });
});

describe('connected capability (the composer offline decision)', () => {
  // The composer lists LOCAL candidates (live sub-agents, persona agents / local
  // tickets) no matter the policy, and ADDS the server roster (invited participants /
  // linked tickets) on top when connected — a union, never a swap, so a late or denied
  // `platform.policy` frame can never starve the pickers by flipping the source.
  // `webviewCapability('connected')` is still the decision the SERVER half reads;
  // `useCapability` snapshots it and re-renders on every pushed frame.
  const setHost = async (platformPolicy: Partial<PlatformPolicySnapshot>, inferenceMode: InferenceMode) => {
    await install();
    fromHost({ type: 'platform.policy', platformPolicy, inferenceMode, baseUrl: 'https://builderforce.ai' });
  };
  const connected = async () => (await import('./useCapability')).webviewCapability('connected');

  it('is off before the host names a mode (Local only) and when connected-features is off', async () => {
    await install();
    expect(await connected()).toBe(false);

    await setHost({ connectedFeatures: false, gatewayInference: true, synchronize: false }, 'hybrid');
    expect(await connected()).toBe(false);
  });

  it('is on for a signed-in Hybrid with connected-features on', async () => {
    await setHost({ connectedFeatures: true, gatewayInference: true, synchronize: false }, 'hybrid');
    expect(await connected()).toBe(true);
  });

  it('stays off on local-only even with connected-features granted', async () => {
    await setHost({ connectedFeatures: true, gatewayInference: false, synchronize: false }, 'local-only');
    expect(await connected()).toBe(false);
  });

  it('flips when a late platform.policy frame arrives, and notifies subscribers', async () => {
    const mod = await import('./platformPolicy');
    mod.installWebviewPlatformPolicy();
    const notified = vi.fn();
    const off = mod.subscribeWebviewPolicy(notified);
    expect(await connected()).toBe(false);

    fromHost({
      type: 'platform.policy',
      platformPolicy: { connectedFeatures: true, gatewayInference: true, synchronize: false },
      inferenceMode: 'hybrid',
      baseUrl: 'https://builderforce.ai',
    });
    expect(await connected()).toBe(true);
    expect(notified).toHaveBeenCalled();

    fromHost({
      type: 'platform.policy',
      platformPolicy: { connectedFeatures: false, gatewayInference: false, synchronize: false },
      inferenceMode: 'local-only',
      baseUrl: 'https://builderforce.ai',
    });
    expect(await connected()).toBe(false);
    off();
  });
});
