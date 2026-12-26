import { danger } from "../globals.js";
import { defaultRuntime } from "../runtime.js";
import { runCommandWithRuntime } from "./cli-utils.js";

/** Runs a `browser` subcommand; a failure is printed as an error and exits with code 1. */
export function runBrowserCommand(action: () => Promise<void>): Promise<void> {
  return runCommandWithRuntime(defaultRuntime, action, (err) => {
    defaultRuntime.error(danger(String(err)));
    defaultRuntime.exit(1);
  });
}
