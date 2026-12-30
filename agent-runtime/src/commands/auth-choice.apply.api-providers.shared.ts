import { ensureAuthProfileStore, resolveAuthProfileOrder } from "../agents/auth-profiles.js";
import { resolveEnvApiKey } from "../agents/model-auth.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import {
  formatApiKeyPreview,
  normalizeApiKeyInput,
  validateApiKeyInput,
} from "./auth-choice.api-key.js";
import { createAuthChoiceAgentModelNoter } from "./auth-choice.apply-helpers.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import { applyDefaultModelChoice } from "./auth-choice.default-model.js";
import { applyAuthProfileConfig } from "./onboard-auth.js";

type ConfigApplier = (config: BuilderForceAgentsConfig) => BuilderForceAgentsConfig;

/** How a provider's API key is found, asked for and stored. */
export type ApiKeyCredentialSpec = {
  /** Provider id: used for the environment lookup and for the `<provider>:default` profile. */
  provider: string;
  /** Environment variable named in the "Use existing ..." question. */
  envLabel: string;
  /** `--token-provider` values whose `--token` belongs to this provider. */
  tokenProviders: readonly string[];
  /** Applied to the token provider before comparing. Without it the comparison is exact. */
  normalizeTokenProvider?: (raw: string) => string;
  /** Shown before the environment question, unless `--token` already supplied the key. */
  introNote?: { title: string; lines: readonly string[] };
  promptMessage: string;
  setApiKey: (key: string, agentDir?: string) => Promise<void>;
};

/** The model a provider selects, and how it is written to the config. */
export type ProviderModelSpec = {
  defaultModel: string;
  /** Model named in the "Default model set to ..." note. Without it no note is shown. */
  noteDefault?: string;
  applyDefaultConfig: ConfigApplier;
  applyProviderConfig: ConfigApplier;
};

/** The normalized `--token` when it was given for this provider. */
function readOptsToken(
  params: ApplyAuthChoiceParams,
  spec: Pick<ApiKeyCredentialSpec, "tokenProviders" | "normalizeTokenProvider">,
): string | undefined {
  const token = params.opts?.token;
  const rawProvider = params.opts?.tokenProvider;
  if (!token || !rawProvider) {
    return undefined;
  }
  const tokenProvider = spec.normalizeTokenProvider?.(rawProvider) ?? rawProvider;
  return spec.tokenProviders.includes(tokenProvider) ? normalizeApiKeyInput(token) : undefined;
}

/** Offer the key found in the environment; undefined when there is none or it is declined. */
export async function confirmEnvApiKey(
  params: ApplyAuthChoiceParams,
  spec: Pick<ApiKeyCredentialSpec, "provider" | "envLabel">,
): Promise<string | undefined> {
  const envKey = resolveEnvApiKey(spec.provider);
  if (!envKey) {
    return undefined;
  }
  const useExisting = await params.prompter.confirm({
    message: `Use existing ${spec.envLabel} (${envKey.source}, ${formatApiKeyPreview(envKey.apiKey)})?`,
    initialValue: true,
  });
  return useExisting ? envKey.apiKey : undefined;
}

export async function promptApiKey(
  params: ApplyAuthChoiceParams,
  message: string,
): Promise<string> {
  const key = await params.prompter.text({ message, validate: validateApiKeyInput });
  return normalizeApiKeyInput(String(key ?? ""));
}

/**
 * Store the provider's key from `--token`, the environment or a prompt, and return it.
 * The environment question is asked even after `--token` was stored, and accepting it
 * replaces the token.
 */
export async function ensureApiKeyCredential(
  params: ApplyAuthChoiceParams,
  spec: ApiKeyCredentialSpec,
): Promise<string> {
  const optsKey = readOptsToken(params, spec);
  if (optsKey !== undefined) {
    await spec.setApiKey(optsKey, params.agentDir);
  } else if (spec.introNote) {
    await params.prompter.note(spec.introNote.lines.join("\n"), spec.introNote.title);
  }

  const envKey = await confirmEnvApiKey(params, spec);
  if (envKey !== undefined) {
    await spec.setApiKey(envKey, params.agentDir);
    return envKey;
  }
  if (optsKey !== undefined) {
    return optsKey;
  }

  const promptedKey = await promptApiKey(params, spec.promptMessage);
  await spec.setApiKey(promptedKey, params.agentDir);
  return promptedKey;
}

/** Like {@link ensureApiKeyCredential}, except that a stored `--token` skips the environment question. */
export async function ensureTokenOrApiKeyCredential(
  params: ApplyAuthChoiceParams,
  spec: ApiKeyCredentialSpec,
): Promise<string> {
  const optsKey = readOptsToken(params, spec);
  if (optsKey === undefined) {
    return await ensureApiKeyCredential(params, spec);
  }
  await spec.setApiKey(optsKey, params.agentDir);
  return optsKey;
}

/** The first profile in the provider's order that is actually stored. */
export async function findStoredProfile(params: ApplyAuthChoiceParams, provider: string) {
  const store = await ensureAuthProfileStore(params.agentDir, { allowKeychainPrompt: false });
  const order = resolveAuthProfileOrder({ cfg: params.config, store, provider });
  const profileId = order.find((id) => Boolean(store.profiles[id]));
  const type = profileId ? store.profiles[profileId]?.type : undefined;
  return profileId && type ? { profileId, type } : undefined;
}

export function withApiKeyProfile(
  config: BuilderForceAgentsConfig,
  provider: string,
  profileId = `${provider}:default`,
): BuilderForceAgentsConfig {
  return applyAuthProfileConfig(config, { profileId, provider, mode: "api_key" });
}

/** Write the provider's model config, as the global default or as an agent override. */
export async function applyProviderModel(
  params: ApplyAuthChoiceParams,
  config: BuilderForceAgentsConfig,
  model: ProviderModelSpec,
): Promise<ApplyAuthChoiceResult> {
  const applied = await applyDefaultModelChoice({
    ...model,
    config,
    setDefaultModel: params.setDefaultModel,
    noteAgentModel: createAuthChoiceAgentModelNoter(params),
    prompter: params.prompter,
  });
  return { config: applied.config, agentModelOverride: applied.agentModelOverride };
}
