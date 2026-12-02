import { describe, expect, it } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { resolveSubagentToolPolicy, isToolAllowedByPolicyName } from "./coding-tools.policy.js";
import {
  canSpawnAtDepth,
  effectiveMaxSpawnDepth,
  subagentOwnerLabel,
} from "./subagent-spawn-depth.js";

const cfgWith = (maxSpawnDepth?: number) =>
  ({ agents: { defaults: { subagents: { maxSpawnDepth } } } }) as unknown as BuilderForceAgentsConfig;

describe("effectiveMaxSpawnDepth", () => {
  it("defaults to 1 and clamps larger config to 1", () => {
    expect(effectiveMaxSpawnDepth(undefined)).toBe(1);
    expect(effectiveMaxSpawnDepth(cfgWith(2))).toBe(1);
    expect(effectiveMaxSpawnDepth(cfgWith(5))).toBe(1);
  });
  it("lets config disable spawning", () => {
    expect(effectiveMaxSpawnDepth(cfgWith(0))).toBe(0);
  });
});

describe("canSpawnAtDepth", () => {
  it("is root-only, whatever maxSpawnDepth says", () => {
    expect(canSpawnAtDepth(cfgWith(2), 0)).toBe(true);
    expect(canSpawnAtDepth(cfgWith(2), 1)).toBe(false);
    expect(canSpawnAtDepth(cfgWith(3), 2)).toBe(false);
  });
  it("is false for root when config disables spawning", () => {
    expect(canSpawnAtDepth(cfgWith(0), 0)).toBe(false);
  });
});

describe("subagentOwnerLabel", () => {
  it("names the main agent for depth-1 children and the orchestrator deeper", () => {
    expect(subagentOwnerLabel(1)).toBe("the main agent");
    expect(subagentOwnerLabel(2)).toBe("the parent orchestrator");
  });
});

describe("regression: maxSpawnDepth 2 never makes a depth-1 child a spawner", () => {
  it("tool policy agrees with spawnSubagentDirect's admission for a depth-1 caller", () => {
    const cfg = cfgWith(2);
    // spawnSubagentDirect refuses (canSpawnAtDepth false) …
    expect(canSpawnAtDepth(cfg, 1)).toBe(false);
    // … so the child is not offered spawn / orchestrator session tools either.
    const policy = resolveSubagentToolPolicy(cfg, 1);
    expect(isToolAllowedByPolicyName("sessions_spawn", policy)).toBe(false);
    expect(isToolAllowedByPolicyName("sessions_list", policy)).toBe(false);
    expect(isToolAllowedByPolicyName("sessions_history", policy)).toBe(false);
  });
});
