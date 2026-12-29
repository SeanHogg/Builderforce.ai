import { localCatalogFor } from "@seanhogg/builderforce-local-inference";
import { discoverWebLlmModels, WEBLLM_PROVIDER } from "../infra/webllm-endpoint.js";
import { upsertAuthProfileWithLock } from "../agents/auth-profiles.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { readSynapseEndpoint, SYNAPSE_PROVIDER } from "../infra/synapse-endpoint.js";
import { normalizeBaseUrl as stripTrailingSlashes } from "../utils/normalize-base-url.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import { applyPrimaryModel } from "./model-picker.js";

const BONSAI_Q4 = [
  {
    id: "ternary-bonsai-1.7b-q4_k_m",
    label: "Ternary Bonsai 1.7B (4-bit, 1.11 GB)",
    repo: "Anonyme843/Ternary_Bonsai_1.7b_Multi-GGUF",
  },
  {
    id: "prism-ml_Bonsai-8B-unpacked-Q4_K_M",
    label: "Bonsai 8B (4-bit, 5.20 GB)",
    repo: "bartowski/prism-ml_Bonsai-8B-unpacked-GGUF",
  },
];
const VLLM_DEFAULT_BASE_URL = "http://127.0.0.1:8000/v1";
const VLLM_DEFAULT_API_KEY = "local";
const DISCOVERY_TIMEOUT_MS = 5000;
const MANUAL_MODEL_VALUE = "__manual";

type LocalBackend = typeof SYNAPSE_PROVIDER | typeof WEBLLM_PROVIDER | "vllm";

type DiscoveredModel = {
  id: string;
  label?: string;
  hint?: string;
};

type OpenAiModelsResponse = {
  data?: Array<{
    id?: string;
    owned_by?: string;
  }>;
};

function normalizeBaseUrl(value: string): string {
  return stripTrailingSlashes(value.trim());
}

function toModelKey(provider: string, modelId: string): string {
  return `${provider}/${modelId}`;
}

async function discoverOpenAiCompatibleModels(
  baseUrl: string,
  apiKey?: string,
): Promise<DiscoveredModel[]> {
  try {
    const response = await fetch(`${normalizeBaseUrl(baseUrl)}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
      signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
    });
    if (!response.ok) {
      return [];
    }
    const data = (await response.json()) as OpenAiModelsResponse;
    const dedupe = new Set<string>();
    const models: DiscoveredModel[] = [];
    for (const item of data.data ?? []) {
      const id = typeof item.id === "string" ? item.id.trim() : "";
      if (!id || dedupe.has(id)) {
        continue;
      }
      dedupe.add(id);
      const ownedBy = typeof item.owned_by === "string" ? item.owned_by.trim() : "";
      models.push({
        id,
        hint: ownedBy || undefined,
      });
    }
    return models;
  } catch {
    return [];
  }
}

async function promptModelSelection(params: {
  models: DiscoveredModel[];
  defaultModel: string;
  message: string;
  placeholder: string;
  prompter: ApplyAuthChoiceParams["prompter"];
}): Promise<string> {
  if (params.models.length === 0) {
    const manual = await params.prompter.text({
      message: params.message,
      initialValue: params.defaultModel,
      placeholder: params.placeholder,
      validate: (value) => (value?.trim() ? undefined : "Required"),
    });
    return String(manual ?? "").trim();
  }

  const manualOptionLabel = "Enter model manually";
  const selected = await params.prompter.select({
    message: params.message,
    options: [
      ...params.models.map((model) => ({
        value: model.id,
        label: model.label ?? model.id,
        hint: model.hint,
      })),
      { value: MANUAL_MODEL_VALUE, label: manualOptionLabel },
    ],
    initialValue: params.models[0]?.id,
  });

  if (selected !== MANUAL_MODEL_VALUE) {
    return String(selected).trim();
  }

  const manual = await params.prompter.text({
    message: params.message,
    initialValue: params.defaultModel,
    placeholder: params.placeholder,
    validate: (value) => (value?.trim() ? undefined : "Required"),
  });
  return String(manual ?? "").trim();
}

/** Configure the native Synapse HTTP engine from its discovery announcement. */
export async function configureSynapse({
  config,
  prompter,
}: Pick<ApplyAuthChoiceParams, "config" | "prompter">) {
  const endpoint = await readSynapseEndpoint();
  const baseUrl = `${endpoint?.baseUrl ?? "http://127.0.0.1:11434"}/v1`;
  const models = endpoint
    ? (await discoverOpenAiCompatibleModels(baseUrl, endpoint.token)).filter(
        (row) => row.hint === "bfi",
      )
    : [];
  const available = BONSAI_Q4.filter((preset) => !models.some((row) => row.id === preset.id));
  const modelId = await promptModelSelection({
    models: [...models, ...available.map((row) => ({ ...row, hint: "Requires bfi pull" }))],
    defaultModel: BONSAI_Q4[0].id,
    message: "BuilderForce Desktop model",
    placeholder: BONSAI_Q4[0].id,
    prompter,
  });
  const preset = available.find((row) => row.id === modelId);
  if (preset) {
    await prompter.note(`bfi pull ${preset.repo}:Q4_K_M`, "Install on the BuilderForce Desktop host");
  }
  if (!endpoint) {
    await prompter.note("Start the native engine with bfi serve.", "BuilderForce Desktop");
  }
  return configureLocalModel(config, SYNAPSE_PROVIDER, modelId, baseUrl, 16_384);
}

export async function configureWebLlm({ config, prompter }: Pick<ApplyAuthChoiceParams, "config" | "prompter">) {
  const installed = await discoverWebLlmModels();
  const catalog = localCatalogFor("webllm").filter((row) => row.tools);
  const models = new Map(installed.filter((row) => row.tools).map((row) => [row.id, { id: row.id, hint: "Ready" }]));
  for (const row of catalog) {
    if (!models.has(row.model)) models.set(row.model, { id: row.model, hint: "Load in the local WebLLM model panel" });
  }
  const modelId = await promptModelSelection({
    models: [...models.values()], defaultModel: catalog[0]?.model ?? "", message: "Local WebGPU / WebLLM model",
    placeholder: "WebLLM model ID", prompter,
  });
  const host = installed.find((row) => row.id === modelId);
  if (!host) await prompter.note(`Open the local model panel and download ${modelId} for WebLLM.`, "Local WebGPU");
  const window = host?.contextWindow ?? catalog.find((row) => row.model === modelId)?.contextTokens ?? 4096;
  return configureLocalModel(config, WEBLLM_PROVIDER, modelId, host?.endpoint.baseUrl ?? "http://webllm.local", window);
}

function configureLocalModel(
  config: BuilderForceAgentsConfig, provider: string, modelId: string, baseUrl: string, contextWindow: number,
) {
  const existing = config.models?.providers?.[provider];
  const definitions = [...(existing?.models ?? [])];
  if (!definitions.some((model) => model.id === modelId)) {
    definitions.push({
      id: modelId,
      name: modelId,
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow,
      maxTokens: Math.min(4096, Math.floor(contextWindow / 4)),
    });
  }
  const next: BuilderForceAgentsConfig = {
    ...config,
    models: {
      ...config.models,
      providers: {
        ...config.models?.providers,
        [provider]: {
          ...existing,
          baseUrl,
          api: "openai-completions",
          apiKey: "local",
          models: definitions,
        },
      },
    },
  };
  return { config: next, modelRef: toModelKey(provider, modelId) };
}

function applyVllmProviderConfig(
  cfg: BuilderForceAgentsConfig,
  baseUrl: string,
  apiKey: string,
  modelId: string,
) {
  const next: BuilderForceAgentsConfig = {
    ...cfg,
    models: {
      ...cfg.models,
      mode: cfg.models?.mode ?? "merge",
      providers: {
        ...cfg.models?.providers,
        vllm: {
          baseUrl: normalizeBaseUrl(baseUrl),
          api: "openai-completions",
          apiKey: "VLLM_API_KEY",
          models: [
            {
              id: modelId,
              name: modelId,
              reasoning: false,
              input: ["text"],
              cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
              contextWindow: 128000,
              maxTokens: 8192,
            },
          ],
        },
      },
    },
  };

  process.env.VLLM_API_KEY = apiKey;
  return applyPrimaryModel(next, toModelKey("vllm", modelId));
}

async function applyLocalVllmSetup(
  params: ApplyAuthChoiceParams,
): Promise<BuilderForceAgentsConfig> {
  await params.prompter.note(
    "For llama.cpp, run an OpenAI-compatible server (e.g. llama-server) and use its /v1 URL here.",
    "llama.cpp",
  );

  const baseUrlInput = await params.prompter.text({
    message: "Local server base URL",
    initialValue: VLLM_DEFAULT_BASE_URL,
    placeholder: VLLM_DEFAULT_BASE_URL,
    validate: (value) => {
      const raw = String(value ?? "").trim();
      if (!raw) {
        return "Required";
      }
      try {
        new URL(raw);
        return undefined;
      } catch {
        return "Please enter a valid URL";
      }
    },
  });
  const baseUrl = normalizeBaseUrl(String(baseUrlInput ?? ""));

  const apiKeyInput = await params.prompter.text({
    message: "API key (blank uses 'local')",
    initialValue: VLLM_DEFAULT_API_KEY,
    placeholder: VLLM_DEFAULT_API_KEY,
  });
  const apiKey = String(apiKeyInput ?? "").trim() || VLLM_DEFAULT_API_KEY;

  const discovery = params.prompter.progress("Discovering models from /models...");
  const discoveredModels = await discoverOpenAiCompatibleModels(baseUrl, apiKey);
  discovery.stop(
    discoveredModels.length > 0
      ? `Found ${discoveredModels.length} model${discoveredModels.length === 1 ? "" : "s"}.`
      : "No models discovered (you can enter one manually).",
  );

  const modelId = await promptModelSelection({
    models: discoveredModels,
    defaultModel: "local-model",
    message: "Default model ID",
    placeholder: "meta-llama/Llama-3.1-8B-Instruct",
    prompter: params.prompter,
  });

  await upsertAuthProfileWithLock({
    profileId: "vllm:default",
    credential: { type: "api_key", provider: "vllm", key: apiKey },
    agentDir: params.agentDir,
  });

  const nextConfig = applyVllmProviderConfig(params.config, baseUrl, apiKey, modelId);
  await params.prompter.note(
    `Configured local OpenAI-compatible endpoint at ${baseUrl} with default model ${toModelKey("vllm", modelId)}.`,
    "Local setup",
  );
  return nextConfig;
}

async function promptLocalBackend(
  prompter: ApplyAuthChoiceParams["prompter"],
): Promise<LocalBackend> {
  return await prompter.select<LocalBackend>({
    message: "Local backend",
    options: [
      { value: WEBLLM_PROVIDER, label: "Local WebGPU / WebLLM", hint: "Uses the local model panel through the native connector" },
      {
        value: SYNAPSE_PROVIDER,
        label: "BuilderForce Desktop",
        hint: "Discovers models served by the native Builderforce engine",
      },
      {
        value: "vllm",
        label: "llama.cpp / vLLM / LiteLLM",
        hint: "Uses OpenAI-compatible /v1 endpoint",
      },
    ],
    initialValue: WEBLLM_PROVIDER,
  });
}

export async function applyAuthChoiceLocal(
  params: ApplyAuthChoiceParams,
): Promise<ApplyAuthChoiceResult | null> {
  if (params.authChoice !== "local") {
    return null;
  }

  await params.prompter.note(
    [
      "Local model/cache paths are installation-specific and are not hardcoded.",
      "This setup discovers models from your running local backend.",
      "Optional path overrides can be configured later (e.g. BFI_MODELS_DIR, memorySearch.local.*).",
    ].join("\n"),
    "Local setup",
  );

  const backend = await promptLocalBackend(params.prompter);
  if (backend !== "vllm") {
    const next = backend === WEBLLM_PROVIDER ? await configureWebLlm(params) : await configureSynapse(params);
    return { config: applyPrimaryModel(next.config, next.modelRef) };
  }
  return { config: await applyLocalVllmSetup(params) };
}
