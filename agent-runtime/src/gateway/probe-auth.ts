import type { BuilderForceAgentsConfig } from "../config/config.js";

export function resolveGatewayProbeAuth(params: {
  cfg: BuilderForceAgentsConfig;
  /** Defaults to the configured `gateway.mode`. */
  mode?: "local" | "remote";
  env?: NodeJS.ProcessEnv;
}): { token?: string; password?: string } {
  const env = params.env ?? process.env;
  const mode = params.mode ?? (params.cfg.gateway?.mode === "remote" ? "remote" : "local");
  const authToken = params.cfg.gateway?.auth?.token;
  const authPassword = params.cfg.gateway?.auth?.password;
  const remote = params.cfg.gateway?.remote;

  const token =
    mode === "remote"
      ? typeof remote?.token === "string" && remote.token.trim()
        ? remote.token.trim()
        : undefined
      : env.BUILDERFORCE_AGENTS_GATEWAY_TOKEN?.trim() ||
        (typeof authToken === "string" && authToken.trim() ? authToken.trim() : undefined);

  const password =
    env.BUILDERFORCE_AGENTS_GATEWAY_PASSWORD?.trim() ||
    (mode === "remote"
      ? typeof remote?.password === "string" && remote.password.trim()
        ? remote.password.trim()
        : undefined
      : typeof authPassword === "string" && authPassword.trim()
        ? authPassword.trim()
        : undefined);

  return { token, password };
}
