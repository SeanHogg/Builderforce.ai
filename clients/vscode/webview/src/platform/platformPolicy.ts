import { BUILDERFORCE_PLATFORM_ORIGINS, EDITOR_GATEWAY_BASE } from '@builderforce/device-auth';
import {
  classifyPlatformRequest,
  createGuardedPlatformFetch,
  createPlatformPolicy,
  createPlatformRequestAccount,
  isInferenceMode,
  PlatformAccessDenied,
  platformApiPath,
  platformHttpUrl,
  platformRequestMethod,
  platformRequestNeedsAccount,
  platformRequestRefusal,
  type InferenceMode,
  type PlatformCapability,
  type PlatformPolicySnapshot,
} from '@builderforce/local-first';
import type { CapabilityInputs } from '../../../src/tools/capabilityStates';
import { handleFrame } from '../bridge/bridgeTransport';
import { onInit } from '../bridge/bridgeState';

/**
 * The webview realm's copy of the host policy. It is not a second policy: the host
 * (`webviewHostBridge`) pushes its snapshot AND its mode, and a request is decided by the
 * SAME shared gate (`platformRequestRefusal`) as the host's global fetch, the web app and
 * Rovr — so a signed-in Hybrid run's writes are not refused here and let through there.
 *
 * The host sends nothing of an account's while nobody is signed in (`allowsBackgroundPlatformRequests`), and neither does this
 * page: such a request is answered "signed out" here, before the network, and goes out again once an init frame names a session.
 */
const policy = createPlatformPolicy();
/** Refused (`local-only`) until the host names the mode. */
let mode: InferenceMode = 'local-only';
const requests = createPlatformRequestAccount(() => globalThis.location?.href);
const origins = new Set<string>(BUILDERFORCE_PLATFORM_ORIGINS);
const defaultGateway = new URL(EDITOR_GATEWAY_BASE);
let gateway = defaultGateway;
let installed = false;
/** Whether the host says a session exists. Undefined until an init frame names it: no capability, and nothing answered for it. */
let signedIn: boolean | undefined;

export const webviewPlatformPolicy = () => policy;

/**
 * The inputs `capabilityStates` derives from, as this realm knows them: the host-pushed policy
 * snapshot and the session flag the init frame carries. A `local-only` mode reaches nothing, so
 * every traffic-carrying grant reads as denied. Read through `useCapability` (`./useCapability`),
 * the ONE capability read in a webview.
 */
export function webviewCapabilityInputs(): CapabilityInputs {
  const snapshot = policy.snapshot();
  const reachable = mode !== 'local-only';
  return {
    signedIn: signedIn === true,
    synchronize: reachable && snapshot.synchronize,
    gatewayInference: reachable && snapshot.gatewayInference,
    connectedFeatures: reachable && snapshot.connectedFeatures,
  };
}

// ── Reactive policy changes ──────────────────────────────────────────────────
// The host pushes a `platform.policy` frame on init and again on every policy change, and re-posts
// init on every auth change. A consumer that read the inputs once at first render computed for the
// stale (default-denied) state — both `@`/`#` typeaheads starved while signed in — so `useCapability`
// subscribes here and re-renders on every change.

const policyListeners = new Set<() => void>();

function emitPolicyChanged(): void {
  for (const listener of [...policyListeners]) listener();
}

export function subscribeWebviewPolicy(listener: () => void): () => void {
  policyListeners.add(listener);
  return () => policyListeners.delete(listener);
}

export const webviewPlatformRequestAccount = requests.snapshot;

function rememberOrigin(value: string | undefined): void {
  if (!value) return;
  try {
    origins.add(new URL(value).origin);
  } catch {
    // An unparseable base URL is not a platform origin. The host settings UI reports it.
  }
}

/** Apply a host snapshot. Missing fields are left as they are; a missing snapshot denies nothing new. */
export function applyWebviewPlatformPolicy(frame: {
  platformPolicy?: Partial<PlatformPolicySnapshot> | null;
  inferenceMode?: unknown;
  baseUrl?: string;
  webUrl?: string;
}): void {
  rememberOrigin(frame.baseUrl);
  rememberOrigin(frame.webUrl);
  if (frame.baseUrl) gateway = platformHttpUrl(frame.baseUrl) ?? defaultGateway;
  if (isInferenceMode(frame.inferenceMode)) mode = frame.inferenceMode;
  if (frame.platformPolicy && typeof frame.platformPolicy === 'object') policy.set(frame.platformPolicy);
  // The mode/snapshot may have flipped a capability — wake every `useCapability` consumer
  // (the `@`/`#` pickers) so a late-arriving frame un-starves them.
  emitPolicyChanged();
}

/** The capability refusing this request, or null (not the platform, or it may go). */
function refusalFor(url: URL, method: string): PlatformCapability | null {
  if (!origins.has(url.origin)) return null;
  return platformRequestRefusal({ pathname: platformApiPath(url, gateway, defaultGateway), method }, { mode, snapshot: policy.snapshot() });
}

/** The host says nobody is signed in, and only an account gets an answer to this platform request. */
function wantsSession(url: URL, method: string): boolean {
  return signedIn === false && platformRequestNeedsAccount({ pathname: platformApiPath(url, gateway, defaultGateway), method });
}

/** The request names its own caller: a guest's or an invitation's token, or one the host minted before its frame came. */
function carriesCredential(input: string | URL | Request, init?: RequestInit): boolean {
  const headers = init?.headers ?? (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined);
  return new Headers(headers).has('Authorization');
}

/** What the platform says to an account's request without one. Every client of this page already reads it as "signed out", not as a fault. */
const signedOutAnswer = (): Response =>
  new Response(JSON.stringify({ error: 'signed_out', code: 'signed_out' }), { status: 401, headers: { 'Content-Type': 'application/json' } });

export function installWebviewPlatformPolicy(): void {
  if (installed) return;
  installed = true;
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const guarded = createGuardedPlatformFetch<string | URL | Request>({
    policy,
    fetch: (input, init) => nativeFetch(input, init),
    decide: (_capability, input, init) => {
      const parsed = platformHttpUrl(input, globalThis.location?.href);
      return parsed ? refusalFor(parsed, platformRequestMethod(input, init)) : null;
    },
    onRequest: requests.record,
  });
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const parsed = platformHttpUrl(input, globalThis.location?.href);
    if (!parsed) return nativeFetch(input, init);
    if (!origins.has(parsed.origin)) return nativeFetch(input, init);
    const method = platformRequestMethod(input, init);
    const capability = classifyPlatformRequest(platformApiPath(parsed, gateway, defaultGateway), method);
    // What the mode refuses is refused as ever, by the guard.
    if (!refusalFor(parsed, method) && wantsSession(parsed, method) && !carriesCredential(input, init)) {
      requests.record({ capability, url: parsed.href, outcome: 'blocked', at: new Date().toISOString() });
      return Promise.resolve(signedOutAnswer());
    }
    return guarded(input, init, capability);
  }) as typeof fetch;

  const NativeWebSocket = globalThis.WebSocket;
  if (NativeWebSocket) {
    globalThis.WebSocket = class extends NativeWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        const parsed = platformHttpUrl(url, globalThis.location?.href);
        if (parsed && origins.has(parsed.origin)) {
          const refused = refusalFor(parsed, 'GET') ?? (wantsSession(parsed, 'GET') ? 'connected-feature' : null);
          requests.record({
            capability: refused ?? classifyPlatformRequest(platformApiPath(parsed, gateway, defaultGateway)),
            url: parsed.href,
            outcome: refused ? 'blocked' : 'attempted',
            at: new Date().toISOString(),
          });
          if (refused) throw new PlatformAccessDenied(refused);
        }
        super(url, protocols);
      }
    };
  }

  onInit((init) => {
    signedIn = init.signedIn;
    applyWebviewPlatformPolicy({ platformPolicy: init.platformPolicy, inferenceMode: init.inferenceMode, baseUrl: init.baseUrl });
  });
  handleFrame('platform.policy', (frame) => {
    applyWebviewPlatformPolicy(frame as { platformPolicy?: Partial<PlatformPolicySnapshot>; inferenceMode?: unknown; baseUrl?: string; webUrl?: string });
  });
}
