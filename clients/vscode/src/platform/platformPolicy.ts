import * as vscode from "vscode";
import { BUILDERFORCE_PLATFORM_ORIGINS, EDITOR_GATEWAY_BASE, derivePlatformWebBase, resolvePlatformBaseUrl } from "@builderforce/device-auth";
import {
  classifyPlatformRequest,
  createGuardedPlatformFetch,
  createPlatformPolicy,
  createPlatformRequestAccount,
  platformApiPath,
  platformHttpUrl,
  platformRequestMethod,
  platformRequestRefusal,
  platformSendPermission,
  resolveInferencePolicy,
  PlatformAccessDenied,
  type InferenceMode,
  type PlatformCapability,
  type PlatformPolicySnapshot,
} from "@builderforce/local-first";
import { bindInferenceMode, inferenceModeState, onDidChangeInferenceMode } from "../models/inferenceModeSetting";

const policy = createPlatformPolicy();
/** The mode in force — refused (`local-only`) until the first signed-in read resolves it. */
let mode: InferenceMode = "local-only";

/** The inference mode the request gate decides with (carried to the webview realm too). */
export function platformInferenceMode(): InferenceMode {
  return mode;
}

/** Does the CURRENT policy snapshot permit this capability? Synchronous read of the live
 *  gate state — unlike `platformRequestRefusalFor` (which reads the cached `mode` used at
 *  request time), this reflects an in-flight or test-set snapshot immediately. The G27
 *  self-check uses it to decide whether a denial is currently in force. */
export function platformCapabilityAllows(capability: PlatformCapability): boolean {
  return policy.allows(capability);
}

/** Automatic editor polling requires both an account and a connected-feature grant. */
export function allowsBackgroundPlatformRequests(): boolean {
  return mode !== "local-only" && inferenceModeState().signedIn && policy.allows("connected-feature");
}
const requests = createPlatformRequestAccount();
const nativeFetch = globalThis.fetch.bind(globalThis);
const defaultGateway = new URL(EDITOR_GATEWAY_BASE);
let restoreFetch: (() => void) | undefined;

export function platformPolicy() {
  return policy;
}

export const platformRequestAccount = requests.snapshot;

/** Resolve the same origins and gateway mount the editor's transports use. */
function platformPath(input: string | URL | Request): string | null {
  const url = platformHttpUrl(input);
  if (!url) return null;
  const config = vscode.workspace.getConfiguration("builderforce");
  const base = resolvePlatformBaseUrl(config.get<string>("baseUrl"), EDITOR_GATEWAY_BASE);
  const gateway = platformHttpUrl(base);
  const web = platformHttpUrl(resolvePlatformBaseUrl(config.get<string>("webUrl"), derivePlatformWebBase(base)));
  const origins = new Set<string>(BUILDERFORCE_PLATFORM_ORIGINS);
  if (gateway) origins.add(gateway.origin);
  if (web) origins.add(web.origin);
  if (!origins.has(url.origin)) return null;
  return platformApiPath(url, gateway, defaultGateway);
}

/** The capability a request needs — the shared route table, for this editor's origins. */
export function platformCapabilityFor(input: string | URL | Request, init?: RequestInit): PlatformCapability | null {
  const pathname = platformPath(input);
  return pathname === null ? null : classifyPlatformRequest(pathname, platformRequestMethod(input, init));
}

/**
 * Which capability refuses this request, or null when it may go — THE shared gate
 * (`platformRequestRefusal`), the same decision the web app and Rovr make for the same
 * URL in the same mode. Not the platform ⇒ null.
 */
export function platformRequestRefusalFor(input: string | URL | Request, init?: RequestInit): PlatformCapability | null {
  const pathname = platformPath(input);
  if (pathname === null) return null;
  return platformRequestRefusal({ pathname, method: platformRequestMethod(input, init) }, { mode, snapshot: policy.snapshot() });
}

/** Preflight an authenticated request before a token exchange can open the network. */
export function assertPlatformRequestAllowed(url: string, init?: RequestInit): void {
  const refused = platformRequestRefusalFor(url, init);
  if (!refused) return;
  requests.record({ capability: refused, url, outcome: "blocked", at: new Date().toISOString() });
  throw new PlatformAccessDenied(refused);
}

/** Account for a platform signalling socket at the host-to-webview handoff. */
export function allowPlatformSocket(input: string): boolean {
  const capability = platformCapabilityFor(input);
  if (!capability) return false;
  const refused = platformRequestRefusalFor(input);
  requests.record({
    capability: refused ?? capability,
    url: input,
    outcome: refused ? "blocked" : "attempted",
    at: new Date().toISOString(),
  });
  return !refused;
}

/** An explicit capability call (`platformFetch(…, 'synchronize')`): that capability, strictly. */
const guarded = createGuardedPlatformFetch({
  policy,
  fetch: (input, init) => nativeFetch(input, init),
  onRequest: requests.record,
});

/** Every other platform request (the global `fetch`): the shared request gate. */
const gatedGlobal = createGuardedPlatformFetch<string | URL | Request>({
  policy,
  fetch: (input, init) => nativeFetch(input, init),
  onRequest: requests.record,
  decide: (_capability, input, init) => platformRequestRefusalFor(input, init),
});

export function platformFetch(
  input: string,
  init: RequestInit | undefined,
  capability: PlatformCapability,
): Promise<Response> {
  return guarded(input, init, capability);
}

export function assertPlatformCapability(capability: PlatformCapability): void {
  policy.assert(capability);
}

export const outboxSendPermission = platformSendPermission(policy);

/** The advanced `builderforce.platform.*` overrides — the capabilities whose setting the
 *  person EXPLICITLY set in their USER settings; an unset one follows the inference mode.
 *  Each is `"scope": "application"` and is read from `globalValue` only: a cloned
 *  repository's `.vscode/settings.json` must never open a capability (or undo Local only). */
const OVERRIDABLE: readonly (keyof PlatformPolicySnapshot)[] = [
  "synchronize", "gatewayInference", "connectedFeatures", "modelDownloads", "directProviders", "externalMcp", "gitRemotes",
];

function explicitOverrides(): Partial<PlatformPolicySnapshot> {
  const config = vscode.workspace.getConfiguration("builderforce");
  const overrides: Partial<PlatformPolicySnapshot> = {};
  for (const field of OVERRIDABLE) {
    const seen = config.inspect?.<boolean>(`platform.${field}`);
    const value = seen?.globalValue;
    if (typeof value === "boolean") overrides[field] = value;
  }
  return overrides;
}

/** The mode-derived policy (`resolveInferencePolicy`), then the explicit overrides. The
 *  scoped `authenticate` grant of a sign-in in flight is left as it stands. */
function refreshPolicy(): void {
  const state = inferenceModeState();
  const resolved = resolveInferencePolicy({ mode: state.chosen ? state.mode : null, signedIn: state.signedIn, overrides: explicitOverrides() });
  const { authenticate: _authenticate, ...derived } = resolved.snapshot;
  mode = resolved.mode;
  policy.set(derived);
}

export async function withPlatformAuthentication<R>(work: () => Promise<R>): Promise<R> {
  policy.set({ authenticate: true });
  try {
    return await work();
  } finally {
    policy.set({ authenticate: false });
  }
}

let markResolved: () => void = () => undefined;
const resolved = new Promise<void>((resolve) => {
  markResolved = resolve;
});

/**
 * Resolves once the policy reflects the person's real state — the first signed-in read
 * has landed and the mode-derived snapshot is applied. Every platform call activation
 * starts (the heartbeat, the assigned-work poll, the codebase scan) waits on it: before
 * it, a signed-in person would read as signed out and be refused as Local only.
 */
export function platformPolicyResolved(): Promise<void> {
  return resolved;
}

/**
 * `secretKey`: the editor key's SecretStorage name — signed in decides the default mode.
 * The fetch guard is installed at once (the snapshot starts refused, so nothing leaks
 * meanwhile); the policy is resolved — {@link platformPolicyResolved} — only after the
 * secret read, never computed from a not-yet-read signed-out default.
 */
export function bindPlatformPolicy(context: vscode.ExtensionContext, secretKey?: string): Promise<void> {
  const signedInRead = bindInferenceMode(context, secretKey);
  void signedInRead.then(() => {
    refreshPolicy();
    markResolved();
  });
  context.subscriptions.push(onDidChangeInferenceMode(refreshPolicy));
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("builderforce.platform")) refreshPolicy();
  }));
  if (restoreFetch) return resolved;
  const guardedGlobal: typeof fetch = (input, init) => {
    const capability = platformCapabilityFor(input, init);
    if (!capability) return nativeFetch(input, init);
    return gatedGlobal(input, init, capability);
  };
  globalThis.fetch = guardedGlobal;
  restoreFetch = () => {
    if (globalThis.fetch === guardedGlobal) globalThis.fetch = nativeFetch;
    restoreFetch = undefined;
  };
  context.subscriptions.push({ dispose: () => restoreFetch?.() });
  return resolved;
}
