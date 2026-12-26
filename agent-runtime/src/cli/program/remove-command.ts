import type { Command } from "commander";

/** Unregister a command (commander has no public API for this); a no-op when it is not registered. */
export function removeCommand(program: Command, command: Command) {
  const commands = program.commands as Command[];
  const index = commands.indexOf(command);
  if (index >= 0) {
    commands.splice(index, 1);
  }
}
