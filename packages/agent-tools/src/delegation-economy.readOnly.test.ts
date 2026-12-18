import { describe, expect, it } from "vitest";
import { duplicateOfLiveChild } from "./delegation-economy.js";

const child = (command: string) => [{ handle: "a1", brief: "Check the tree.", started: [command] }];

describe("duplicateOfLiveChild read-only rule (the shared read-only shell classifier)", () => {
  it("regression: git status / ls are still never refused", () => {
    expect(duplicateOfLiveChild("git status", child("git status"))).toBeNull();
    expect(duplicateOfLiveChild("ls src", child("ls src"))).toBeNull();
    expect(duplicateOfLiveChild("git -C api diff", child("git -C api diff"))).toBeNull();
  });

  it("regression: git branch <name> and git remote add are not read-only, so a live child's copy is refused", () => {
    expect(duplicateOfLiveChild("git branch foo", child("git branch foo"))).toBe("a1 is already running this — call wait_agents for its result");
    expect(duplicateOfLiveChild("git remote add o https://x", child("git remote add o https://x"))).not.toBeNull();
  });

  it("bare git branch listing stays read-only", () => {
    expect(duplicateOfLiveChild("git branch -a", child("git branch -a"))).toBeNull();
  });
});
