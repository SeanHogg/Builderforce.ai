import { describe, expect, it } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { resolveGatewayProbeAuth } from "./probe-auth.js";

const gateway = {
  auth: { token: " local-token ", password: " local-pass " },
  remote: { token: " remote-token ", password: " remote-pass " },
};
const cfg = (mode?: "local" | "remote") =>
  ({ gateway: { ...gateway, ...(mode ? { mode } : {}) } }) as BuilderForceAgentsConfig;

describe("resolveGatewayProbeAuth", () => {
  it("regression: without a mode it follows the configured gateway mode", () => {
    const local = { token: "local-token", password: "local-pass" };
    const remote = { token: "remote-token", password: "remote-pass" };
    expect(resolveGatewayProbeAuth({ cfg: cfg(), env: {} })).toEqual(local);
    expect(resolveGatewayProbeAuth({ cfg: cfg("local"), env: {} })).toEqual(local);
    expect(resolveGatewayProbeAuth({ cfg: cfg("remote"), env: {} })).toEqual(remote);
  });

  it("an explicit mode wins over the configured one", () => {
    expect(resolveGatewayProbeAuth({ cfg: cfg("remote"), mode: "local", env: {} }).token).toBe(
      "local-token",
    );
  });

  it("the env token applies to local mode only, the env password to both", () => {
    const env = {
      BUILDERFORCE_AGENTS_GATEWAY_TOKEN: "env-token",
      BUILDERFORCE_AGENTS_GATEWAY_PASSWORD: "env-pass",
    };
    expect(resolveGatewayProbeAuth({ cfg: cfg("local"), env })).toEqual({
      token: "env-token",
      password: "env-pass",
    });
    expect(resolveGatewayProbeAuth({ cfg: cfg("remote"), env })).toEqual({
      token: "remote-token",
      password: "env-pass",
    });
  });
});
