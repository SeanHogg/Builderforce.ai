import { describe, expect, it } from "vitest";
import { machineLocalEntries } from "@seanhogg/builderforce-memory/workspace";
import { managedGitignoreBlock } from "./builderforceGitignore";

describe("builderforceGitignore memory layout", () => {
  it("regression: short-term memory/session/ is ignored and long-term memory/long-term/ is not", () => {
    const lines = managedGitignoreBlock().split("\n");
    expect(lines).toContain("memory/session/");
    expect(lines).not.toContain("memory/long-term/");
    expect(lines).not.toContain("memory/");
  });

  it("renders exactly the manifest's machine-local entries, in the manifest's order", () => {
    const lines = managedGitignoreBlock().split("\n");
    expect(lines.slice(1, 1 + machineLocalEntries().length)).toEqual(machineLocalEntries());
  });
});
