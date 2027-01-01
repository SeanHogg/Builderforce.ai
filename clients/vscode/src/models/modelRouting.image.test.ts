/**
 * `routeComplete` with an image: it goes to the gateway (a vision-capable model), never to an
 * on-device text model, and it is never silently stripped of the picture. Behavioural: the
 * routing seam runs for real, its collaborators are stubbed (same stubs as the pick tests).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  freeOnly: false,
  permission: true,
  freeStream: vi.fn(),
  complete: vi.fn(async () => ({ text: "gateway answer" })),
  completeLocal: vi.fn(async () => ({ text: "local answer" })),
}));

vi.mock("vscode", () => ({}));
vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),

  completeLocalFirst: vi.fn(),
  createFreeAutoStream: h.freeStream,
  createHostModelStream: (input: { pinned(): string | null }) => input.pinned() ? h.completeLocal : h.complete,
  localFirstApplies: () => false,
  pageRuntimePin: () => null,
  NO_LOCAL_MODEL: "no_local_model",
  NO_SPECIFIC_MODEL: "no_specific_model",
  NOT_SIGNED_IN: "not_signed_in",
}));
vi.mock("@seanhogg/builderforce-local-inference", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  clientPinOf: () => null,
  localRuntime: () => ({ onDevice: false, gatewayVendor: undefined, label: "Local" }),
  formatLocalModelRef: (p: string, m: string) => `local/${p}/${m}`,
}));
vi.mock("../gateway/gateway", () => ({

  getApiKey: vi.fn(async () => "key"),
  getBaseUrl: () => "https://api.example",
  getLocalModelsConfig: () => ({ enabled: true, localFirst: true, freeOnlyFallback: h.freeOnly, endpoints: {} }),
}));
vi.mock("../auth/localEndpointAuth", () => ({ authorizeLocalEndpoint: async () => ({ ok: true }) }));
vi.mock("../auth/providerConnect", () => ({ editorAccounts: () => ({ hybridAccounts: async () => ({ accounts: [] }) }) }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));
vi.mock("./localModels", () => ({ probeLocalFirstRuntimes: async () => [], probeOnDeviceRuntimes: async () => [] }));
vi.mock("./modelState", () => ({ resolveEffectiveModelChoice: async () => ({ model: "auto" }) }));
vi.mock("../native/nativeGatewayStream", () => ({ createNativeStream: vi.fn(), nativeTransport: () => ({}) }));
vi.mock("../auth/gatewayAuth", () => ({ gatewayWorkspaceHeaders: () => ({}) }));
vi.mock("../hostBfi/provision", () => ({ hostModelProvisioner: { ensure: vi.fn() } }));
vi.mock("../panels/pageEngineBridge", () => ({ hostPageEngines: { connected: () => false, fetch: () => fetch } }));
vi.mock("../localFirst/localSuccessStorage", () => ({ localSuccessFederation: {}, localSuccessStore: {}, localSuccessTuning: {} }));
vi.mock("../platform/platformPolicy", () => ({ assertPlatformCapability: vi.fn(), platformPolicy: () => ({ allows: () => h.permission }) }));
vi.mock("./inferenceModeSetting", () => ({ currentInferenceMode: () => "hybrid" }));

import { routeStream, routeComplete, type ModelRoute } from "./modelRouting";
import { IMAGE_NEEDS_GATEWAY, hasImageParts, textOnly } from "../chat/chatContent";
import type { ChatMessage } from "../gateway/gateway";

const secrets = {} as never;
const cloud: ModelRoute = { model: "auto", inferenceMode: "hybrid" };
const local: ModelRoute = { model: "local/ollama/m", inferenceMode: "hybrid", local: { provider: "ollama", model: "m", endpoint: { baseUrl: "http://127.0.0.1:11434" } } } as ModelRoute;
const withImage: ChatMessage[] = [
  { role: "system", content: "read it" },
  { role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AA==" } }] },
];
const withTextParts: ChatMessage[] = [{ role: "user", content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] }];

beforeEach(() => {
  h.freeOnly = false;
  h.permission = true;
  h.freeStream.mockClear();
  h.complete.mockClear();
  h.completeLocal.mockClear();
});

describe("routeComplete with an image", () => {
  it("goes to the gateway with the image part intact", async () => {
    expect(await routeComplete(cloud, secrets, withImage, undefined, { temperature: 0, maxTokens: 1024 })).toBe("gateway answer");
    // The sampling bounds reach the gateway call (and so its body).
    expect(h.complete).toHaveBeenCalledWith(expect.objectContaining({ messages: withImage, model: "auto", temperature: 0, maxTokens: 1024 }));
    expect(h.completeLocal).not.toHaveBeenCalled();
  });

  it("refuses an on-device route, and a local-only one, instead of dropping the image", async () => {
    await expect(routeComplete(local, secrets, withImage)).rejects.toThrow(IMAGE_NEEDS_GATEWAY);
    await expect(routeComplete({ ...cloud, inferenceMode: "local-only" }, secrets, withImage)).rejects.toThrow(IMAGE_NEEDS_GATEWAY);
    expect(h.complete).not.toHaveBeenCalled();
    expect(h.completeLocal).not.toHaveBeenCalled();
  });

  it("gives an on-device model text parts joined as text", async () => {
    await routeComplete(local, secrets, withTextParts);
    expect(h.completeLocal).toHaveBeenCalledWith(expect.objectContaining({ model: local.model, messages: [{ role: "user", content: "a\nb" }] }));
  });
});

describe("chat content helpers", () => {
  it("sees an image part, and only an image part", () => {
    expect(hasImageParts(withImage)).toBe(true);
    expect(hasImageParts(withTextParts)).toBe(false);
    expect(hasImageParts([{ role: "user", content: "plain" }, { role: "assistant", content: null }])).toBe(false);
  });

  it("textOnly joins text parts, passes strings and null through, and refuses an image", () => {
    expect(textOnly(withTextParts)).toEqual([{ role: "user", content: "a\nb" }]);
    expect(textOnly([{ role: "assistant", content: null }, { role: "user", content: "x" }])).toEqual([{ role: "assistant", content: null }, { role: "user", content: "x" }]);
    expect(() => textOnly(withImage)).toThrow(IMAGE_NEEDS_GATEWAY);
  });
});

describe("Hybrid Free escalation", () => {
  it("opts in only for Hybrid Auto and rechecks permission before a transfer", () => {
    const auto: ModelRoute = { inferenceMode: "hybrid" };
    routeStream(auto, "key");
    expect(h.freeStream).not.toHaveBeenCalled();
    h.freeOnly = true;
    for (const route of [local, { ...auto, model: "explicit" }, { ...auto, routingMode: "byo_pool" as const },
      { ...local, inferenceMode: "local-only" as const }, { ...auto, inferenceMode: "specific" as const, model: "selected" }]) {
      routeStream(route, "key");
    }
    expect(h.freeStream).not.toHaveBeenCalled();
    routeStream({ ...auto, accounts: vi.fn() }, "key");
    expect(h.freeStream).toHaveBeenCalledOnce();
    const config = h.freeStream.mock.calls[0]![0];
    expect(config.accounts).toBeUndefined();
    expect(config.localSuccessFederation).toBeUndefined();
    expect(config.allowed()).toBe(true);
    h.permission = false;
    expect(config.allowed()).toBe(false);
    h.permission = true;
    h.freeOnly = false;
    expect(config.allowed()).toBe(false);
  });

  it("blocks image transfers on the Free route", async () => {
    h.freeOnly = true;
    await expect(routeComplete(cloud, secrets, withImage)).rejects.toThrow(IMAGE_NEEDS_GATEWAY);
    expect(h.freeStream).not.toHaveBeenCalled();
    expect(h.complete).not.toHaveBeenCalled();
  });
});
