import { describe, expect, it } from "vitest";
import { argsPauseEvenInAuto, commandOfArgs, commandPausesEvenInAuto } from "./autoPausePredicate";

describe("commandPausesEvenInAuto", () => {
  it("a destructive git command pauses, an ordinary one does not", () => {
    expect(commandPausesEvenInAuto("git reset --hard HEAD~1")).toBe(true);
    expect(commandPausesEvenInAuto("git clean -fd")).toBe(true);
    expect(commandPausesEvenInAuto("git status")).toBe(false);
    expect(commandPausesEvenInAuto("npm test")).toBe(false);
  });

  it("an argv array is read as one command line", () => {
    expect(commandPausesEvenInAuto(["git", "reset", "--hard"])).toBe(true);
    expect(commandPausesEvenInAuto(["git", "status"])).toBe(false);
  });

  it("anything that is no command never pauses", () => {
    expect(commandPausesEvenInAuto(undefined)).toBe(false);
    expect(commandPausesEvenInAuto(42)).toBe(false);
    expect(commandPausesEvenInAuto([1, 2])).toBe(false);
  });
});

describe("commandOfArgs / argsPauseEvenInAuto", () => {
  it("reads the command off an argument bag of any shape", () => {
    expect(commandOfArgs({ command: "ls" })).toBe("ls");
    expect(commandOfArgs(null)).toBeUndefined();
    expect(commandOfArgs([{ command: "ls" }])).toBeUndefined();
    expect(commandOfArgs("git reset --hard")).toBeUndefined();
  });

  it("judges the call's arguments", () => {
    expect(argsPauseEvenInAuto({ command: "git clean -f" })).toBe(true);
    expect(argsPauseEvenInAuto({ path: "a.ts" })).toBe(false);
    expect(argsPauseEvenInAuto(undefined)).toBe(false);
  });
});
