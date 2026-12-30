/**
 * Shared harness for the auth-choice handler tests. Import it before the handler under test:
 * it replaces the environment lookup, the profile store and the credential setters, and
 * records every question, note and stored key in the order it happened.
 */
import { vi } from "vitest";
import type { WizardPrompter } from "../wizard/prompts.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import type { AuthChoice } from "./onboard-types.js";
import { createExitThrowingRuntime, createWizardPrompter } from "./test-wizard-helpers.js";

export type RecordedEvent = unknown[];

export const h = {
  events: [] as RecordedEvent[],
  /** Environment keys by provider id. */
  envKeys: new Map<string, string>(),
  storedProfiles: {} as Record<string, { type: string; provider: string }>,
};

export function resetAuthChoiceHarness(): void {
  h.events.length = 0;
  h.envKeys.clear();
  h.storedProfiles = {};
}

vi.mock("../agents/model-auth.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../agents/model-auth.js")>()),
  resolveEnvApiKey: (provider: string) => {
    const apiKey = h.envKeys.get(provider);
    return apiKey ? { apiKey, source: "env: TEST" } : null;
  },
}));

vi.mock("../agents/auth-profiles.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../agents/auth-profiles.js")>()),
  ensureAuthProfileStore: async () => ({ version: 1, profiles: h.storedProfiles }),
  resolveAuthProfileOrder: () => ["missing:profile", ...Object.keys(h.storedProfiles)],
}));

vi.mock("./onboard-auth.js", async (importOriginal) => {
  const recorder =
    (name: string) =>
    async (...args: unknown[]) => {
      h.events.push([name, ...args]);
    };
  const setters = [
    "setCloudflareAiGatewayConfig",
    "setGeminiApiKey",
    "setHuggingfaceApiKey",
    "setKimiCodingApiKey",
    "setLitellmApiKey",
    "setMinimaxApiKey",
    "setMoonshotApiKey",
    "setOpencodeZenApiKey",
    "setOpenrouterApiKey",
    "setQianfanApiKey",
    "setSyntheticApiKey",
    "setTogetherApiKey",
    "setVeniceApiKey",
    "setVercelAiGatewayApiKey",
    "setXaiApiKey",
    "setXiaomiApiKey",
    "setZaiApiKey",
    "writeOAuthCredentials",
  ];
  return {
    ...(await importOriginal<typeof import("./onboard-auth.js")>()),
    ...Object.fromEntries(setters.map((name) => [name, recorder(name)])),
  };
});

export const AGENT_DIR = "/agents/test";
export const ENV_KEY = "env-key-123456";

type RunOptions = Partial<ApplyAuthChoiceParams> & {
  acceptEnv?: boolean;
  /** Answers to text questions, in order. A question past the end gets `undefined`. */
  answers?: string[];
  selected?: string;
};

function createRecordingPrompter({
  acceptEnv = false,
  answers = [],
  selected = "",
}: Pick<RunOptions, "acceptEnv" | "answers" | "selected">): WizardPrompter {
  const remaining = [...answers];
  return createWizardPrompter({
    note: async (message, title) => {
      h.events.push(["note", title, message]);
    },
    confirm: async ({ message, initialValue }) => {
      h.events.push(["confirm", message, initialValue]);
      return acceptEnv;
    },
    text: async ({ message, validate }) => {
      h.events.push(["text", message, validate?.("  ")]);
      return remaining.shift() as string;
    },
    select: (async ({ message }: { message: string }) => {
      h.events.push(["select", message]);
      return selected;
    }) as WizardPrompter["select"],
  });
}

/** Runs a handler with an empty config and the global default model, unless overridden. */
export function createRunner(
  handler: (params: ApplyAuthChoiceParams) => Promise<ApplyAuthChoiceResult | null>,
) {
  return async (authChoice: AuthChoice, options: RunOptions = {}) => {
    const { acceptEnv, answers, selected, ...overrides } = options;
    return await handler({
      authChoice,
      config: {},
      prompter: createRecordingPrompter({ acceptEnv, answers, selected }),
      runtime: createExitThrowingRuntime(),
      agentDir: AGENT_DIR,
      setDefaultModel: true,
      ...overrides,
    });
  };
}

export const envQuestion = (label: string): RecordedEvent => [
  "confirm",
  `Use existing ${label} (env: TEST, env-…3456)?`,
  true,
];

export const keyQuestion = (message: string): RecordedEvent => ["text", message, "Required"];

export const defaultNote = (model: string): RecordedEvent => [
  "note",
  "Model configured",
  `Default model set to ${model}`,
];
