import {
  discoverHuggingfaceModels,
  isHuggingfacePolicyLocked,
} from "../agents/huggingface-models.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import {
  applyProviderModel,
  ensureTokenOrApiKeyCredential,
  withApiKeyProfile,
} from "./auth-choice.apply.api-providers.shared.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import { ensureModelAllowlistEntry } from "./model-allowlist.js";
import {
  applyHuggingfaceProviderConfig,
  setHuggingfaceApiKey,
  HUGGINGFACE_DEFAULT_MODEL_REF,
} from "./onboard-auth.js";

/** Offer every model the key can reach, in its plain, cheapest and fastest variants. */
async function selectHuggingfaceModel(
  params: ApplyAuthChoiceParams,
  hfKey: string,
): Promise<string> {
  const models = await discoverHuggingfaceModels(hfKey);
  const modelRefPrefix = "huggingface/";
  const options: { value: string; label: string }[] = [];
  for (const m of models) {
    const baseRef = `${modelRefPrefix}${m.id}`;
    const label = m.name ?? m.id;
    options.push({ value: baseRef, label });
    options.push({ value: `${baseRef}:cheapest`, label: `${label} (cheapest)` });
    options.push({ value: `${baseRef}:fastest`, label: `${label} (fastest)` });
  }
  const defaultRef = HUGGINGFACE_DEFAULT_MODEL_REF;
  options.sort((a, b) => {
    if (a.value === defaultRef) {
      return -1;
    }
    if (b.value === defaultRef) {
      return 1;
    }
    return a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
  });
  if (options.length === 0) {
    return defaultRef;
  }
  if (options.length === 1) {
    return options[0].value;
  }
  return await params.prompter.select({
    message: "Default Hugging Face model",
    options,
    initialValue: options.some((o) => o.value === defaultRef) ? defaultRef : options[0].value,
  });
}

function applyHuggingfaceDefault(
  config: BuilderForceAgentsConfig,
  modelRef: string,
): BuilderForceAgentsConfig {
  const withProvider = applyHuggingfaceProviderConfig(config);
  const existingModel = withProvider.agents?.defaults?.model;
  const withPrimary = {
    ...withProvider,
    agents: {
      ...withProvider.agents,
      defaults: {
        ...withProvider.agents?.defaults,
        model: {
          ...(existingModel && typeof existingModel === "object" && "fallbacks" in existingModel
            ? {
                fallbacks: (existingModel as { fallbacks?: string[] }).fallbacks,
              }
            : {}),
          primary: modelRef,
        },
      },
    },
  };
  return ensureModelAllowlistEntry({ cfg: withPrimary, modelRef });
}

export async function applyAuthChoiceHuggingface(
  params: ApplyAuthChoiceParams,
): Promise<ApplyAuthChoiceResult | null> {
  if (params.authChoice !== "huggingface-api-key") {
    return null;
  }

  const hfKey = await ensureTokenOrApiKeyCredential(params, {
    provider: "huggingface",
    envLabel: "Hugging Face token",
    tokenProviders: ["huggingface"],
    introNote: {
      title: "Hugging Face",
      lines: [
        "Hugging Face Inference Providers offer OpenAI-compatible chat completions.",
        "Create a token at: https://huggingface.co/settings/tokens (fine-grained, 'Make calls to Inference Providers').",
      ],
    },
    promptMessage: "Enter Hugging Face API key (HF token)",
    setApiKey: setHuggingfaceApiKey,
  });

  const selectedModelRef = await selectHuggingfaceModel(params, hfKey);
  if (isHuggingfacePolicyLocked(selectedModelRef)) {
    await params.prompter.note(
      "Provider locked — router will choose backend by cost or speed.",
      "Hugging Face",
    );
  }

  return await applyProviderModel(params, withApiKeyProfile(params.config, "huggingface"), {
    defaultModel: selectedModelRef,
    noteDefault: selectedModelRef,
    applyDefaultConfig: (config) => applyHuggingfaceDefault(config, selectedModelRef),
    applyProviderConfig: applyHuggingfaceProviderConfig,
  });
}
