import { describe, expect, it } from "vitest";
import { duplicateOfLiveChild } from "./delegation-economy.js";

const child = (command: string) => [{ handle: "a1", brief: "Check the tree.", started: [command] }];
const REFUSAL = "a1 is already running this — call wait_agents for its result";

describe("duplicateOfLiveChild: the shared read-only classifier is intentionally stricter than the old private one", () => {
  it("regression: bare `node x.js`, `npm run build` and `pnpm install` are not read-only, so a live child's copy is refused", () => {
    for (const command of ["node x.js", "npm run build", "pnpm install"]) {
      expect(duplicateOfLiveChild(command, child(command))).toBe(REFUSAL);
    }
  });

  it("regression: `git branch`, `git remote` and `git stash list` are read-only, so they are never refused", () => {
    for (const command of ["git branch", "git remote", "git stash list"]) {
      expect(duplicateOfLiveChild(command, child(command))).toBeNull();
    }
  });
});
