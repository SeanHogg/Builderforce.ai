import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({ l10n: { t: (s: string) => s } }));

import { approvalRequestFor, nativeNeedsConfirm, pausesEvenInAuto } from "./nativeRunTool";

const defs = [
  { name: "run_command", description: "", parameters: {}, mutating: true, execute: async () => "" },
  { name: "edit_file", description: "", parameters: {}, mutating: true, execute: async () => "" },
] as never;
const DESTRUCTIVE = { command: "git reset --hard HEAD~1" };
const REASON = "Auto is on, but this command is destructive.";

describe("a destructive command in Auto", () => {
  it("regression: still pauses in Auto, while an ordinary mutating call does not", () => {
    const gate = nativeNeedsConfirm(defs, "acceptEdits", undefined);
    expect(gate({ name: "run_command", args: DESTRUCTIVE })).toBe(true);
    expect(gate({ name: "run_command", args: { command: "pnpm test" } })).toBe(false);
    expect(gate({ name: "edit_file", args: { path: "a.ts" } })).toBe(false);
  });

  it("regression: its approval request carries the reason Auto did not cover it", () => {
    const req = approvalRequestFor(defs, undefined, "run_command", DESTRUCTIVE, undefined, { on: true, reason: REASON });
    expect(req.autoPauseReason).toBe(REASON);
  });

  it("gives no reason with Auto off, or for a call Auto does cover", () => {
    expect(approvalRequestFor(defs, undefined, "run_command", DESTRUCTIVE, undefined, { on: false, reason: REASON }).autoPauseReason).toBeUndefined();
    expect(approvalRequestFor(defs, undefined, "edit_file", { path: "a.ts" }, undefined, { on: true, reason: REASON }).autoPauseReason).toBeUndefined();
    expect(approvalRequestFor(defs, undefined, "run_command", DESTRUCTIVE).autoPauseReason).toBeUndefined();
  });

  it("regression: a catalog alias of run_command (bash, shell) is caught by the gate and the reason too", () => {
    const gate = nativeNeedsConfirm(defs, "acceptEdits", undefined);
    for (const alias of ["bash", "shell", "run_terminal_cmd"]) {
      expect(pausesEvenInAuto(defs, alias, DESTRUCTIVE)).toBe(true);
      expect(gate({ name: alias, args: DESTRUCTIVE })).toBe(true);
      expect(pausesEvenInAuto(defs, alias, { command: "ls" })).toBe(false);
    }
  });

  it("pausesEvenInAuto: only a destructive shell command", () => {
    expect(pausesEvenInAuto(defs, "run_command", DESTRUCTIVE)).toBe(true);
    expect(pausesEvenInAuto(defs, "run_command", { command: "ls" })).toBe(false);
    expect(pausesEvenInAuto(defs, "edit_file", DESTRUCTIVE)).toBe(false);
  });
});
