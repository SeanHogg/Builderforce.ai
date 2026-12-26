import { Command } from "commander";
import { describe, expect, it } from "vitest";
import { removeCommand } from "./remove-command.js";

describe("removeCommand", () => {
  it("removes only the given command and ignores an unregistered one", () => {
    const program = new Command();
    const alpha = program.command("alpha");
    program.command("beta");

    removeCommand(program, alpha);
    expect(program.commands.map((cmd) => cmd.name())).toEqual(["beta"]);

    removeCommand(program, alpha);
    expect(program.commands.map((cmd) => cmd.name())).toEqual(["beta"]);
  });
});
