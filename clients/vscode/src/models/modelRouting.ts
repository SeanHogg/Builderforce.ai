/**
 * WHERE a turn runs — the ONE place that answers it, for every AI surface in the editor.
 *
 * Two questions have to be answered together and were previously answered apart:
 *
 *   1. WHICH model serves this turn (an explicit pick, the project's Evermind, the
 *      configured default, or gateway auto) — `modelState.resolveEffectiveModelChoice`;
 *   2. WHICH transport that implies — the gateway, a runtime on this machine (a local
 *      pin), or LOCAL FIRST: with local inference enabled and nothing pinned, each call
 *      tries a capable on-device model and falls over to the gateway
 *      (`@seanhogg/builderforce-local-inference`).
 *
 * Answering (2) at each call site is what let them drift: the chat participant honoured a
 * picked model while the codebase scanner read `builderforce.defaultModel` straight from
 * configuration, so pinning a local model in the picker left the scanner talking to the
 * gateway under a different model entirely. A third copy of the rule had leaked into the
 * gateway client itself, which then had to know what a local model was.
 *
 * So the decision lives here, once, and every surface asks for a {@link ModelRoute}
 * rather than deriving one. `modelState` still owns the model POLICY (what the user
 * picked, what the project pins); this module owns the consequence. The route CONTRACT is
 * `modelRoute.ts`, the OnDeviceTasks port's shape `onDeviceTasks.ts`; every transport stays
 * here (`modelRouting.test.ts`: only this module reaches for one).
 *
 * What deliberately does NOT route through here: the gateway's server-side services —
 * the personality block, builder insights, platform MCP tools, the model catalog.
 * Those are not completions a local runtime could serve; they are products of the
 * gateway. Telemetry, error reports and traces likewise keep going to the gateway
 * regardless of where inference ran.
 */

import { currentKimiCodeModel } from "@builderforce/model-catalog";
import type * as vscode from "vscode";
import {
  completeLocal,
  completeLocalFirst,
  BrainRequestError,
  type OnDeviceObserver,
  createHostModelStream,
  localFirstApplies,
  NO_LOCAL_MODEL,
  NO_SPECIFIC_MODEL,
  NOT_SIGNED_IN,
  pageRuntimePin,
  type BrainStreamFn,
  type HostModelStreamInput,
  type ModelFallbackEvent,
} from "@seanhogg/builderforce-brain-embedded";
import {
  clientPinOf,
  isServableLocalModel,
  servedRef,
  localRuntime,
  formatLocalModelRef,
  type ByoOrderQuery,
  type LocalFirstAccounts,
  type LocalFirstAttemptRecord,
  type LocalModel,
  type LocalRuntimeProbe,
} from "@seanhogg/builderforce-local-inference";
import {
  complete,
  getApiKey,
  getBaseUrl,
  getLocalModelsConfig,
  type ChatMessage,
  type CompletionOptions,
} from "../gateway/gateway";
import { hasImageParts, IMAGE_NEEDS_GATEWAY, textOnly } from "../chat/chatContent";
import { authorizeLocalEndpoint } from "../auth/localEndpointAuth";
import { editorAccounts } from "../auth/providerConnect";
import { logLine } from "../diagnostics/errorReporter";
import { declaredLocalModels, lastProbedLocalModels, probeLocalFirstRuntimes, probeOnDeviceRuntimes, type LocalModelsConfig } from "./localModels";
import { resolveEffectiveModelChoice, type EffectiveModelChoice } from "./modelState";
import { createNativeStream } from "../native/nativeGatewayStream";
import { gatewayWorkspaceHeaders } from "../auth/gatewayAuth";
import { hostModelProvisioner } from "../hostBfi/provision";
import { hostPageEngines } from "../panels/pageEngineBridge";
import { localSuccessFederation, localSuccessStore, localSuccessTuning } from "../localFirst/localSuccessStorage";
import { assertPlatformCapability, platformFetch, platformPolicy } from "../platform/platformPolicy";
import { currentInferenceMode } from "./inferenceModeSetting";
import { unauthorizedError, type ModelRoute, type RouteRequest } from "./modelRoute";
import { createOnDeviceTasks } from "../tickets/onDeviceTasks";

export type { ModelRoute, RouteRequest } from "./modelRoute";
export { routeCatalogEngine } from "./catalogEngine";
export { onDeviceModelAvailable } from "../tickets/onDeviceTasks";

/**
 * The model a RUN asks for, decided once by the host (`modelState.resolveEffectiveModelChoice`, persona precedence included) and handed
 * to both the run's request and its transport (`resolveModelRoute`'s `choice`).
 */
export function resolveRunModelChoice(secrets: vscode.SecretStorage, personaModel?: string): Promise<EffectiveModelChoice> {
  return resolveEffectiveModelChoice(secrets, personaModel);
}

/**
 * Resolve the route for a turn. Safe to call signed out — every lookup underneath is
 * best-effort — which is what lets a caller ask BEFORE deciding whether sign-in is
 * required (see {@link routeRequiresSignIn}).
 */
export async function resolveModelRoute(secrets: vscode.SecretStorage, request: RouteRequest = {}): Promise<ModelRoute> {
  const configuredMode = currentInferenceMode();
  const inferenceMode = request.exactModel && configuredMode !== "local-only" ? "specific" : configuredMode;
  const route = await resolveChoiceRoute(secrets, { ...(request.choice ?? (await resolveEffectiveModelChoice(secrets))), inferenceMode }, request);
  // The accounts this editor calls itself (Kimi), placed for the call's context (role, project, arc stage, agentic):
  // tried in Hybrid Auto, and for "use my connected accounts" (`byo_pool`) in Hybrid and Specific — never Local only.
  // The shared stream owns the rule; this only supplies them.
  const accounts = (query: ByoOrderQuery): Promise<LocalFirstAccounts> => editorAccounts(secrets).hybridAccounts(query);
  if (inferenceMode === "hybrid" || (route.routingMode === "byo_pool" && inferenceMode !== "local-only")) return { ...route, accounts };
  return route.inferenceMode === "local-only" && !route.local && !route.localFirst ? onDeviceOnly(route, request) : route;
}

/**
 * The runtimes an UNPINNED turn may try on this machine — and, for a real turn the first
 * time it finds no Bonsai cached, the native `bfi` engine in the editor starts provisioning one
 * for the turns after it (`hostBfi/provision.ts`; a no-op without the native engine or
 * after the session's one attempt). Gated exactly like the probe: local models on,
 * local-first on.
 */
async function unpinnedLocalProbes(config: LocalModelsConfig, request: RouteRequest): Promise<LocalRuntimeProbe[]> {
  if (request.turn && config.enabled && config.localFirst) hostModelProvisioner.ensure();
  return probeLocalFirstRuntimes(config);
}

/**
 * LOCAL ONLY with no local route yet — a gateway model chosen, or a pin this machine
 * cannot serve: the turn still runs on this machine, on whatever the runtimes offer (the
 * shared stream sets the gateway pick aside). Nothing probed ⇒ the route stays as it is,
 * and `routeStream` fails it `no_local_model`.
 */
async function onDeviceOnly(route: ModelRoute, request: RouteRequest): Promise<ModelRoute> {
  const probes = await unpinnedLocalProbes(getLocalModelsConfig(), request);
  return probes.some((p) => p.models.some(isServableLocalModel)) ? { ...route, localFirst: { probes } } : route;
}

async function resolveChoiceRoute(secrets: vscode.SecretStorage, choice: ModelRoute, request: RouteRequest): Promise<ModelRoute> {
  const saved = /^(local|direct)\/kimi-code\/([^/]+)$/.exec(choice.model ?? "");
  if (saved && currentKimiCodeModel(saved[2]!) !== saved[2]) {
    choice = { ...choice, model: `${saved[1]}/kimi-code/${currentKimiCodeModel(saved[2]!)}` };
  }
  const config = getLocalModelsConfig();
  // `clientPinOf`, not the bare local grammar: the picker lists a connected Kimi account's
  // models as `direct/kimi-code/…`, and only this machine can reach Kimi — that pick must
  // reach the authorizer below (CLI login, else the workspace connect), not the gateway.
  const pin = clientPinOf(choice.model);
  if (!pin) return withLocalFirst(choice, config, request);
  // A model the chat webview runs (`local/bfi/…`, `local/webllm/…`) is served over the
  // page-engine bridge: it needs a port for its runtime, not a configured endpoint — the
  // webview, or for a runtime the registry lets fall back to the host (`bfi`) the
  // extension host's own worker once a model file is cached (`hostBfi/`). With neither,
  // the turn goes to the gateway rather than failing — exactly like a pin whose runtime
  // was removed.
  // Local only: a runtime that leaves this machine (the registry's `onDevice: false` —
  // Kimi Code) is never dispatched or authorized; the caller routes the turn on-device.
  if (choice.inferenceMode === "local-only" && !localRuntime(pin.provider).onDevice) return choice;
  const page = pageRuntimePin(choice.model);
  if (page) return hostPageEngines.connected(page.provider) ? { ...choice, local: page } : choice;
  // A pin can outlive the thing it points at — an on-device runtime removed from
  // settings. No endpoint means no local route, so the turn falls back to the gateway
  // rather than dispatching at `undefined`. Kimi is the exception: its endpoint comes
  // WITH its credential, so a Kimi pin with nothing on this machine yet still goes to the
  // authorizer — which offers to connect the account instead of quietly swapping models.
  const endpoint = config.endpoints[pin.provider];
  if (!endpoint && pin.provider !== "kimi-code") return choice;
  // Credential resolved HERE, once per turn, because it is the last async moment before
  // the transport is built — `routeStream` is synchronous by design and a fifteen-minute
  // Kimi token cannot be refreshed from inside it. A provider that cannot authorize falls
  // back to the gateway rather than dispatching a request that is certain to 401.
  const authorized = await authorizeLocalEndpoint(pin.provider, endpoint, secrets, { interactive: request.turn === true });
  if (!authorized.ok) {
    // Only Specific promises the pick and nothing else; Hybrid answers with Auto.
    const failTurn = choice.inferenceMode === "specific" && localRuntime(pin.provider).gatewayVendor !== undefined;
    if (request.turn) logLine(`[route] ${choice.model} could not run on this machine (${authorized.detail}); ${failTurn ? "failing the turn" : "routing to the gateway"}.`);
    if (failTurn) return { ...choice, unauthorized: { provider: pin.provider, detail: authorized.detail } };
    return request.turn && choice.model && choice.inferenceMode === "hybrid" ? { ...choice, pickUnavailable: { model: choice.model, detail: authorized.detail } } : choice;
  }
  if (request.turn) logLine(`[route] ${choice.model} runs on this machine via ${pin.provider}.`);
  return { ...choice, local: { ...pin, endpoint: authorized.endpoint } };
}

/**
 * LOCAL FIRST for an unpinned turn. Any model choice — an explicit pick, the project's
 * Evermind pin, a role pin, the configured default — names what the user wants and wins
 * outright, and so does an explicit "use my connected accounts" (`byo_pool`); only "let
 * the gateway route" is open to being served on this machine first (`localFirstApplies`,
 * the rule the web app's stream reads too). Probing is memoized in `localModels`, so
 * asking per turn costs nothing while nothing changed.
 */
async function withLocalFirst(choice: ModelRoute, config: LocalModelsConfig, request: RouteRequest): Promise<ModelRoute> {
  if (!localFirstApplies(choice)) return choice;
  const probes = await unpinnedLocalProbes(config, request);
  if (!probes.some((p) => p.models.some(isServableLocalModel))) return choice;
  return { ...choice, localFirst: { probes } };
}

/**
 * The live on-device runtimes as the run's window gate reads them — the SAME memoized
 * probe the local-first route uses, gated only on local models being enabled, so a
 * PINNED local model is packed for the window its runtime reports even with local-first off.
 */
export function localWindowProbes(): Promise<LocalRuntimeProbe[]> {
  return probeOnDeviceRuntimes(getLocalModelsConfig());
}

/**
 * The runtimes Hybrid may move an unpinned turn onto — empty unless local-first is on.
 * Routing reads THIS, never {@link localWindowProbes}: knowing a window is not a vote to route.
 */
export function localFirstCandidates(): Promise<LocalRuntimeProbe[]> {
  return probeLocalFirstRuntimes(getLocalModelsConfig());
}

/**
 * The local rows this host holds without a probe — a declared runtime's (Kimi Code's, its
 * `max_context_size` as `contextTokens`), read synchronously from the memoized install, so
 * the agent's sync `window()` and the window gate both know a `local/kimi-code/*` window.
 */
export function localWindowModels(): LocalModel[] {
  const declared = declaredLocalModels(getLocalModelsConfig());
  // Declared rows win; the last probe adds the live windows (Ollama's `num_ctx`, …).
  const refs = new Set(declared.map((m) => m.ref));
  return [...declared, ...lastProbedLocalModels().filter((m) => !refs.has(m.ref))];
}

/**
 * Whether this route needs a BuilderForce account. A local turn does not: it is served by
 * hardware the user already owns, so gating it on sign-in would be gating them out of
 * their own machine. A local-first turn does not either — signed out, it simply has no
 * cloud to fall back to.
 */
export function routeRequiresSignIn(route: ModelRoute): boolean {
  // Local only never reaches the gateway, so it never owes an account either.
  return route.inferenceMode !== "local-only" && route.local === undefined && route.localFirst === undefined;
}

/** Whether this route may never reach the gateway (Local only). */
function localOnly(route: ModelRoute): boolean {
  return route.inferenceMode === "local-only";
}

/**
 * Whether this route has nowhere to run: Local only, with nothing on this machine that
 * could take the turn. A surface asks it BEFORE the sign-in gate and offers the
 * `no_local_model` remedies (`noLocalModelPrompt.ts`) — signing in would not help.
 */
export function routeNeedsLocalModel(route: ModelRoute): boolean {
  return localOnly(route) && !route.local && !route.localFirst;
}

/**
 * Whether this route is Specific model with nothing picked — no model, no local pin and
 * not the BYO pool. Specific promises the pick and nothing else, so the turn fails
 * `no_specific_model` (the shared stream throws it too) and a surface asks it BEFORE the
 * sign-in gate to offer "Pick a model" (`noLocalModelPrompt.ts`).
 */
export function routeNeedsSpecificModel(route: ModelRoute): boolean {
  return route.inferenceMode === "specific" && !route.model && !route.local && route.routingMode !== "byo_pool";
}

/**
 * The extension-host log line for a local-first attempt that did NOT serve. The run's
 * own trace records the same fallback as `llm.local_fallback` (brain-embedded); this
 * line also covers the scanner, which has no run trace.
 */
function logLocalFirstAttempt(record: LocalFirstAttemptRecord): void {
  if (record.outcome === "served") return;
  const target = record.attempt.kind === "local" ? record.attempt.ref : "gateway";
  console.warn(`BuilderForce local-first: ${target} ${record.outcome}${record.detail ? ` (${record.detail})` : ""}`);
}

/**
 * The streaming completion fn for a route — run by brain-embedded's
 * `createHostModelStream`, the ONE routing step the web app and Rovr run too. The route
 * was resolved up front (`resolveModelRoute`: the pin's endpoint and credential, the
 * local-first probes), so this only hands it over. Every transport is the SAME shared
 * streamer, so the agent loop, tool-call protocol and error mapping are identical either
 * way; a pin still reaches a DIFFERENT model a run-policy failover names, and every local
 * call is packed for its window.
 *
 * `apiKey` may be undefined only when the route is local; a gateway route without a key
 * is a caller that skipped {@link routeRequiresSignIn}, and throwing here is better than
 * sending an unauthenticated turn that fails opaquely at the gateway.
 *
 * `onFallback` is told when Hybrid's pick failed (transport-class) and the turn was
 * answered with Auto — the surface that started the turn shows the one-line notice
 * (the webview through its run host, the chat participant in its response stream); it is
 * also told once, up front, when the pick could not be authorized here
 * ({@link ModelRoute.pickUnavailable}).
 */
export function routeStream(
  route: ModelRoute,
  apiKey: string | undefined,
  onFallback?: (event: ModelFallbackEvent) => void,
  failoverPolicy?: NonNullable<HostModelStreamInput["failoverPolicy"]>,
): BrainStreamFn {
  if (route.unauthorized) throw unauthorizedError(route.unauthorized);
  if (routeNeedsLocalModel(route)) throw new Error(NO_LOCAL_MODEL);
  if (!apiKey && routeRequiresSignIn(route)) throw new Error(NOT_SIGNED_IN);
  // The pick never ran (it could not be authorized here): say so once, the way a pick that
  // failed mid-call is told — the turn is answered with Auto either way.
  if (route.pickUnavailable) onFallback?.({ from: route.pickUnavailable.model, reason: route.pickUnavailable.detail });
  const cloud = gatewayStreamForRoute(route, apiKey);
  const local = route.local;
  const pinnedRef = local ? formatLocalModelRef(local.provider, local.model) : null;
  return createHostModelStream({
    // The model POLICY (and its strictness) rides on the call from `modelState`; the only
    // host pin is the resolved local one.
    pinned: () => pinnedRef,
    localPin: (ref) => (ref === pinnedRef ? local : null),
    // The turn's local-first probes; for a picked route (none resolved up front) the SAME
    // memoized probe, read only when Hybrid falls back from a failed pick to Auto.
    probes: async () => route.localFirst?.probes ?? localFirstCandidates(),
    ...(route.accounts ? { accounts: route.accounts } : {}),
    cloud: () => cloud,
    // The bridge's fetch answers a page runtime's root (`http://bfi.local`, …) from the
    // webview's engines and passes every other runtime's request to the global fetch.
    fetch: hostPageEngines.fetch(),
    onAttempt: logLocalFirstAttempt,
    // The mode shapes the step; signed in, a turn nothing can serve is `no_local_model`
    // (never a sign-in prompt for someone already signed in).
    mode: () => route.inferenceMode ?? "hybrid",
    signedIn: () => !!apiKey,
    // Hybrid's local-success predictor, trained on this machine's routed turns, and its
    // head shared with the turn's project (signed-in Hybrid only — the shared step decides).
    localSuccess: localSuccessStore,
    localSuccessTuning,
    localSuccessFederation,
    ...(onFallback ? { onFallback } : {}),
    // Who may answer when a pick fails (PRD 51 D3) — the same seam the web passes `webFailoverPolicy` to.
    ...(failoverPolicy ? { failoverPolicy } : {}),
  });
}

function gatewayStreamForRoute(route: ModelRoute, apiKey: string | undefined): BrainStreamFn | null {
  // A run can outlive the gateway setting it captured. Gate each send by its
  // purpose even when the ambient fetch no longer recognizes the old origin.
  return !localOnly(route) && apiKey && platformPolicy().allows("gateway-inference")
    ? createNativeStream(getBaseUrl(), apiKey, (input, init) => platformFetch(input, init, "gateway-inference"), gatewayWorkspaceHeaders)
    : null;
}

/** A review pick resolves independently of the author's route. */
export async function streamReviewModel(
  secrets: vscode.SecretStorage,
  opts: Parameters<BrainStreamFn>[0],
  handlers?: Parameters<BrainStreamFn>[1],
): ReturnType<BrainStreamFn> {
  const route = await resolveModelRoute(secrets, {
    choice: { model: opts.model, modelStrict: true },
    exactModel: true,
  });
  opts.signal?.throwIfAborted();
  if (localOnly(route) && !route.local) throw new Error(NO_LOCAL_MODEL);
  const apiKey = await getApiKey(secrets);
  try {
    return await routeStream(route, apiKey)(opts, handlers);
  } catch (error) {
    if (!(error instanceof BrainRequestError) || error.code !== "strict_pin_not_allowed") throw error;
    const cloud = gatewayStreamForRoute(route, apiKey);
    if (!cloud) throw error;
    opts.signal?.throwIfAborted();
    // Free gateway accounts can use a preferred model with ordinary pool routing.
    // A substituted model must identify itself before its verdict can be considered.
    const result = await cloud({ ...opts, modelStrict: false }, handlers);
    if (!servedRef(result)) throw new Error("The reviewer response did not identify the serving model.");
    return result;
  }
}

/**
 * A non-streaming completion on a route — the twin of {@link routeStream} for the
 * surfaces that summarize rather than converse (the codebase scanner). Keeping both
 * branches here is what stops a non-chat surface quietly staying on the gateway when the
 * user has pinned a local model.
 */
export async function routeComplete(
  route: ModelRoute,
  secrets: vscode.SecretStorage,
  messages: ChatMessage[],
  signal?: AbortSignal,
  options?: CompletionOptions,
): Promise<string> {
  if (route.unauthorized) throw unauthorizedError(route.unauthorized);
  if (hasImageParts(messages)) {
    // An image goes to a vision model through the gateway - never to an on-device text model.
    if (route.local || localOnly(route)) throw new Error(IMAGE_NEEDS_GATEWAY);
    if (routeNeedsSpecificModel(route)) throw new Error(NO_SPECIFIC_MODEL);
    assertPlatformCapability("gateway-inference");
    return complete(secrets, messages, route.model, signal, options);
  }
  const text = textOnly(messages);
  if (route.local) return completeLocal(route.local.endpoint, route.local.model, text, signal, hostPageEngines.fetch());
  if (routeNeedsSpecificModel(route)) throw new Error(NO_SPECIFIC_MODEL);
  const signedIn = Boolean(await getApiKey(secrets));
  if (route.localFirst) {
    const cloudPermitted = !localOnly(route) && platformPolicy().allows("gateway-inference") && signedIn;
    return completeLocalFirst({
      probes: route.localFirst.probes,
      messages: text,
      cloud: cloudPermitted ? () => complete(secrets, messages, route.model, signal, options) : null,
      noModel: localOnly(route) || signedIn ? NO_LOCAL_MODEL : NOT_SIGNED_IN,
      fetch: hostPageEngines.fetch(),
      ...(signal ? { signal } : {}),
      onAttempt: logLocalFirstAttempt,
    });
  }
  if (localOnly(route)) throw new Error(NO_LOCAL_MODEL);
  assertPlatformCapability("gateway-inference");
  return complete(secrets, messages, route.model, signal, options);
}

/**
 * A completion on THIS machine only — never the gateway, whatever the inference mode — for
 * work that is local by definition (`local_research`: free tokens or nothing). The SAME
 * on-device path a local-first turn takes (the memoized probe, the shared plan's ranking,
 * the shared non-streaming completion) with no cloud to fall over to. Gated on local
 * models being enabled, not on local-first (a routing choice for unpinned turns). Private:
 * every caller goes through the OnDeviceTasks port below.
 */
async function completeOnDevice(
  messages: readonly ChatMessage[],
  signal?: AbortSignal,
  /** Told the local model ref that served the completion (a review records which model judged). */
  onServed?: (modelRef: string) => void,
): Promise<string> {
  return completeLocalFirst({
    probes: await probeOnDeviceRuntimes(getLocalModelsConfig()),
    messages: textOnly(messages),
    cloud: null,
    noModel: NO_LOCAL_MODEL,
    fetch: hostPageEngines.fetch(),
    ...(signal ? { signal } : {}),
    onAttempt: (record) => {
      logLocalFirstAttempt(record);
      if (onServed && record.outcome === "served" && record.attempt.kind === "local") onServed(record.attempt.ref);
    },
  });
}

/** The editor's ONE `OnDeviceTasks` port (`onDeviceTasks.ts`) over {@link completeOnDevice}. */
export function onDeviceTasksObserving(observe?: OnDeviceObserver) {
  return createOnDeviceTasks(completeOnDevice, observe);
}

/** The port with no observer: the callers that have no chat (knowledge judgement, local research) record no row. */
export const onDeviceTasks = onDeviceTasksObserving();
