import { describe, expect, it } from "vitest";
import { hookApprovalLine, parseHooksFile } from "./hookConfig";

const [stopHook, preHook] = parseHooksFile(
  JSON.stringify({ hooks: [{ on: "stop", command: "pnpm lint" }, { on: "preTool", tool: "run_command", command: "guard.sh" }] }),
).hooks;

describe("hookApprovalLine", () => {
  it("regression: an unscoped stop hook renders as before", () => {
    expect(hookApprovalLine(stopHook!)).toBe("stop: pnpm lint");
  });

  it("regression: an unscoped preTool hook renders as before, with its tool", () => {
    expect(hookApprovalLine(preHook!)).toBe("preTool (run_command): guard.sh");
  });

  it("prefixes a scoped hook with its repo path", () => {
    expect(hookApprovalLine({ ...preHook!, scope: "api", cwd: "/c/api" })).toBe("api/ — preTool (run_command): guard.sh");
    expect(hookApprovalLine({ ...stopHook!, scope: "libs/web" })).toBe("libs/web/ — stop: pnpm lint");
  });
});
