/**
 * A pick whose family the local engine can never load, in every inference mode (own-model spec
 * section 4, "Serve"): where only the pick may answer the turn fails with the typed reason; where
 * another model answers the person is told. `./tenantUnsupported.test.ts` covers the listing.
 *
 * Behavioural: the real route decision (`routeTenantPick`), the real sender (`routeStream`,
 * `routeComplete`, `streamReviewModel`) and the real shared stream; only the editor's IO is stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const MODEL = "local/bfi/tenant-ll";
const REASON = "This model's type isn't supported by the local engine yet.";

const h = vi.hoisted(() => ({
  mode: "hybrid" as "hybrid" | "specific" | "local-only",
  probes: [] as unknown[],
  engine: "auto",
  ensure: vi.fn(),
  cloud: vi.fn(async (_call: { model?: string }) => ({ text: "auto", toolCalls: [] })),
}));

vi.mock("vscode", () => ({ l10n: { t: (m: string) => m }, commands: {}, window: {} }));
vi.mock("../bfApi/failoverPreferences", () => ({
  readFailoverSettings: async () => ({ autoSelectOnFailover: false, byoVendors: ["openai", "xai"], failoverModels: [] }),
}));
vi.mock("../gateway/gateway", () => ({
  getApiKey: async () => "key",
  getBaseUrl: () => "https://api.example",
  getLocalModelsConfig: () => ({ enabled: true, localFirst: true, endpoints: {}, engine: h.engine }),
}));
vi.mock("../auth/localEndpointAuth", () => ({}));
vi.mock("../auth/gatewayAuth", () => ({ gatewayWorkspaceHeaders: undefined }));
vi.mock("../auth/providerConnect", () => ({ editorAccounts: () => ({ hybridAccounts: async () => ({ accounts: [] }) }) }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));
vi.mock("./localModels", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./localModels")>()),
  probeLocalFirstRuntimes: async () => h.probes,
  probeOnDeviceRuntimes: async () => h.probes,
}));
vi.mock("./modelState", () => ({}));
vi.mock("../native/nativeGatewayStream", () => ({ createNativeStream: () => h.cloud }));
vi.mock("../hostBfi/provision", () => ({ hostModelProvisioner: { ensure: h.ensure, ensureModel: vi.fn(async () => "no-fit") } }));
vi.mock("../hostBfi/ownModelSpanPoster", () => ({ postOwnModelSpan: vi.fn() }));
vi.mock("../panels/pageEngineBridge", () => ({ hostPageEngines: { connected: () => true, fetch: () => fetch } }));
vi.mock("../localFirst/localSuccessStorage", () => ({ localSuccessStore: undefined, localSuccessTuning: undefined, localSuccessFederation: undefined }));
vi.mock("../platform/platformPolicy", () => ({ assertPlatformCapability: vi.fn(), platformPolicy: () => ({ allows: () => true }), platformFetch: vi.fn() }));
vi.mock("./inferenceModeSetting", () => ({ currentInferenceMode: () => h.mode }));
vi.mock("./tenantModelRows", () => ({
  installedTenantModelRows: () => undefined,
  isUnsupportedTenantModel: (ref: string) => ref === MODEL,
  tenantLocalModels: () => [],
  tenantTraceId: () => "",
}));

import { chatErrorAction } from "@seanhogg/builderforce-brain-embedded";
import { formatChatErrorVerdict } from "../platform/upgradeAction";
import { resolveModelRoute, routeComplete, routeStream } from "./modelRouting";
import { streamReviewModel } from "./reviewModelStream";
import { routeTenantPick } from "./tenantRoleModels";

const secrets = {} as never;
const choice = { model: MODEL, modelStrict: true };
const call = { messages: [], model: MODEL, modelStrict: true } as never;
const TYPED = { code: "architecture_unsupported", status: 422, message: `architecture_unsupported: ${REASON}` };
const READY = { runtime: "ollama", ok: true, models: [{ ref: "local/ollama/other", provider: "ollama", model: "other", label: "Other", state: "ready" }] };

const thrown = async (work: () => unknown): Promise<unknown> => {
  try {
    await work();
  } catch (error) {
    return error;
  }
  throw new Error("nothing was thrown");
};

beforeEach(() => {
  h.mode = "hybrid";
  h.probes = [];
  h.engine = "auto";
  h.ensure.mockClear();
  h.cloud.mockClear();
});

describe("a picked model of a family the engine cannot load", () => {
  it("regression: Specific fails the turn with the typed reason, never 'no model on this device'", async () => {
    h.mode = "specific";
    const route = await resolveModelRoute(secrets, { turn: true, choice });
    const error = await thrown(() => routeStream(route, "key"));
    expect(error).toMatchObject(TYPED);
    expect(chatErrorAction(error)).toEqual({ kind: "local_engine_failed", engineCode: "architecture_unsupported" });
    expect(h.cloud).not.toHaveBeenCalled();
  });

  it("regression: Local only with another model here says the pick could not answer", async () => {
    h.mode = "local-only";
    h.probes = [READY];
    const route = await resolveModelRoute(secrets, { turn: true, choice });
    expect(route.localFirst?.probes).toEqual([READY]);
    expect(h.ensure).toHaveBeenCalledTimes(1);
    const onFallback = vi.fn();
    routeStream(route, undefined, onFallback);
    expect(onFallback).toHaveBeenCalledExactlyOnceWith({ from: MODEL, reason: REASON });
  });

  it("regression: a Local only fallback respects the selected engine before provisioning BFI", async () => {
    h.mode = "local-only";
    h.engine = READY.runtime;
    h.probes = [READY];
    const route = await resolveModelRoute(secrets, { turn: true, choice });
    expect(route.localFirst?.probes).toEqual([READY]);
    expect(h.ensure).not.toHaveBeenCalled();
    expect(h.cloud).not.toHaveBeenCalled();
  });

  it("Hybrid says so and answers with Auto", async () => {
    const onFallback = vi.fn();
    const stream = routeStream(await resolveModelRoute(secrets, { turn: true, choice }), "key", onFallback);
    expect(await stream(call)).toEqual({ text: "auto", toolCalls: [] });
    expect(onFallback).toHaveBeenCalledExactlyOnceWith({ from: MODEL, reason: REASON });
  });

  it.each(["hybrid", "specific", "local-only"] as const)("regression: a reviewer's own pick fails with the typed reason in %s", async (mode) => {
    h.mode = mode;
    h.probes = [READY];
    expect(await thrown(() => streamReviewModel(secrets, call))).toMatchObject(TYPED);
    expect(h.cloud).not.toHaveBeenCalled();
  });
});

describe("a call that is not a turn (a scan, a judgement)", () => {
  it("fails closed without a device even if a cloud model and credentials exist", async () => {
    await expect(routeComplete({ inferenceMode: "local-only", model: "openai/test" }, secrets, []))
      .rejects.toThrow("no_local_model");
    expect(h.cloud).not.toHaveBeenCalled();
  });

  it("keeps a vision completion in the gateway account pool without trying text-only accounts", async () => {
    const accounts = vi.fn(async () => ({ accounts: [] }));
    const image = { type: "image_url" as const, image_url: { url: "data:image/png;base64,AA==" } };
    await routeComplete({ inferenceMode: "hybrid", routingMode: "byo_pool", accounts }, secrets, [{ role: "user", content: [image] }]);
    expect(accounts).not.toHaveBeenCalled();
    expect(h.cloud.mock.calls[0]![0]).toMatchObject({
      messages: [{ role: "user", content: [image] }], routingMode: "byo_pool", byoVendors: ["openai"],
    });
  });

  it("keeps a specific gateway model strict and forwards cancellation and sampling", async () => {
    const signal = new AbortController().signal;
    await routeComplete({ inferenceMode: "specific", model: "openai/test" }, secrets, [], signal, { temperature: 0 });
    expect(h.cloud.mock.calls[0]![0]).toMatchObject({ model: "openai/test", modelStrict: true, temperature: 0, signal });
  });

  it.each(["specific", "hybrid"] as const)("restricts %s completions to the selected accounts", async inferenceMode => {
    await routeComplete({ inferenceMode, routingMode: "byo_pool" }, secrets, []);
    expect(h.cloud.mock.calls[0]![0]).toMatchObject({ routingMode: "byo_pool", byoVendors: ["openai"] });
  });

  it("regression: it is refused too, and the gateway is never sent the local ref", async () => {
    const route = await resolveModelRoute(secrets, { choice });
    expect(route.local).toBeUndefined();
    expect(await routeComplete(route, secrets, [{ role: "user", content: "x" }])).toBe("auto");
    expect(h.cloud.mock.calls[0]![0].model).toBeUndefined();
  });

  it("regression: Specific fails it with the typed reason", async () => {
    h.mode = "specific";
    const route = await resolveModelRoute(secrets, { choice });
    expect(await thrown(() => routeComplete(route, secrets, []))).toMatchObject(TYPED);
    expect(h.cloud).not.toHaveBeenCalled();
  });
});

describe("the log line", () => {
  it.each([
    ["specific", {}, "failing the turn."],
    ["hybrid", { exactModel: true }, "failing the turn."],
    ["local-only", {}, "only another model on this machine may answer."],
    ["hybrid", {}, "answering with Auto."],
  ] as const)("regression: in %s %o it says what the turn does next", async (inferenceMode, request, next) => {
    const log = vi.fn();
    const deps = { isTenantRef: () => true, ensureModel: vi.fn(), refusal: async () => REASON, log };
    await routeTenantPick({ model: MODEL, inferenceMode }, { turn: true, ...request }, deps);
    expect(log).toHaveBeenCalledExactlyOnceWith(`[route] ${MODEL} is of a type the local engine cannot load; ${next}`);
    expect(deps.ensureModel).not.toHaveBeenCalled();
  });
});

it("regression: the native chat reads the localized sentence, not the API's English", () => {
  const api = "architecture_unsupported: Model bot is a mamba model.";
  expect(formatChatErrorVerdict(api, chatErrorAction(api))).toBe(`${REASON} Pick another model.`);
});
