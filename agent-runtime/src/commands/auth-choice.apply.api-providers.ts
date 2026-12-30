import {
  applyProviderModel,
  ensureApiKeyCredential,
  withApiKeyProfile,
} from "./auth-choice.apply.api-providers.shared.js";
import {
  SPECIAL_API_PROVIDERS,
  type SpecialApiProvider,
} from "./auth-choice.apply.api-providers.special.js";
import {
  API_KEY_PROVIDER_SPECS,
  type ApiKeyProviderSpec,
} from "./auth-choice.apply.api-providers.specs.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import type { AuthChoice } from "./onboard-types.js";

async function applyApiKeyProvider(
  params: ApplyAuthChoiceParams,
  spec: ApiKeyProviderSpec,
): Promise<ApplyAuthChoiceResult> {
  await ensureApiKeyCredential(params, spec.credential);
  return await applyProviderModel(
    params,
    withApiKeyProfile(params.config, spec.credential.provider),
    spec.model,
  );
}

const PROVIDERS: readonly SpecialApiProvider[] = [
  ...SPECIAL_API_PROVIDERS,
  ...API_KEY_PROVIDER_SPECS.map((spec) => ({
    authChoice: spec.authChoice,
    tokenProviders: spec.credential.tokenProviders,
    apply: (params: ApplyAuthChoiceParams) => applyApiKeyProvider(params, spec),
  })),
];

const PROVIDER_BY_AUTH_CHOICE = new Map(PROVIDERS.map((entry) => [entry.authChoice, entry]));

/** Matched exactly. The first entry that accepts a token provider owns it. */
const AUTH_CHOICE_BY_TOKEN_PROVIDER = new Map<string, AuthChoice>();
for (const { authChoice, tokenProviders } of PROVIDERS) {
  for (const tokenProvider of tokenProviders) {
    if (!AUTH_CHOICE_BY_TOKEN_PROVIDER.has(tokenProvider)) {
      AUTH_CHOICE_BY_TOKEN_PROVIDER.set(tokenProvider, authChoice);
    }
  }
}

/** The generic `apiKey` choice becomes the provider's own choice when `--token-provider` names one. */
function resolveApiProviderAuthChoice(params: ApplyAuthChoiceParams): AuthChoice {
  const tokenProvider = params.opts?.tokenProvider;
  if (params.authChoice !== "apiKey" || !tokenProvider) {
    return params.authChoice;
  }
  return AUTH_CHOICE_BY_TOKEN_PROVIDER.get(tokenProvider) ?? params.authChoice;
}

export async function applyAuthChoiceApiProviders(
  params: ApplyAuthChoiceParams,
): Promise<ApplyAuthChoiceResult | null> {
  const provider = PROVIDER_BY_AUTH_CHOICE.get(resolveApiProviderAuthChoice(params));
  return provider ? await provider.apply(params) : null;
}
