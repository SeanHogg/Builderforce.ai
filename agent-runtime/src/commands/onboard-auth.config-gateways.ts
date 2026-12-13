import {
  buildCloudflareAiGatewayModelDefinition,
  resolveCloudflareAiGatewayBaseUrl,
} from "../agents/cloudflare-ai-gateway.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import {
  applyAgentDefaultModelPrimary,
  applyAgentModelAlias,
  applyAliasedProviderWithDefaultModel,
} from "./onboard-auth.config-shared.js";
import {
  CLOUDFLARE_AI_GATEWAY_DEFAULT_MODEL_REF,
  VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF,
} from "./onboard-auth.credentials.js";

export function applyVercelAiGatewayProviderConfig(cfg: BuilderForceAgentsConfig): BuilderForceAgentsConfig {
  return applyAgentModelAlias(cfg, VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF, "Vercel AI Gateway");
}

export function applyCloudflareAiGatewayProviderConfig(
  cfg: BuilderForceAgentsConfig,
  params?: { accountId?: string; gatewayId?: string },
): BuilderForceAgentsConfig {
  const modelRef = CLOUDFLARE_AI_GATEWAY_DEFAULT_MODEL_REF;
  const alias = "Cloudflare AI Gateway";
  const existingProvider = cfg.models?.providers?.["cloudflare-ai-gateway"] as
    | { baseUrl?: unknown }
    | undefined;
  const baseUrl =
    params?.accountId && params?.gatewayId
      ? resolveCloudflareAiGatewayBaseUrl({
          accountId: params.accountId,
          gatewayId: params.gatewayId,
        })
      : typeof existingProvider?.baseUrl === "string"
        ? existingProvider.baseUrl
        : undefined;

  if (!baseUrl) {
    return applyAgentModelAlias(cfg, modelRef, alias);
  }

  return applyAliasedProviderWithDefaultModel(cfg, {
    modelRef,
    alias,
    providerId: "cloudflare-ai-gateway",
    api: "anthropic-messages",
    baseUrl,
    defaultModel: buildCloudflareAiGatewayModelDefinition(),
  });
}

export function applyVercelAiGatewayConfig(cfg: BuilderForceAgentsConfig): BuilderForceAgentsConfig {
  const next = applyVercelAiGatewayProviderConfig(cfg);
  return applyAgentDefaultModelPrimary(next, VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF);
}

export function applyCloudflareAiGatewayConfig(
  cfg: BuilderForceAgentsConfig,
  params?: { accountId?: string; gatewayId?: string },
): BuilderForceAgentsConfig {
  const next = applyCloudflareAiGatewayProviderConfig(cfg, params);
  return applyAgentDefaultModelPrimary(next, CLOUDFLARE_AI_GATEWAY_DEFAULT_MODEL_REF);
}
