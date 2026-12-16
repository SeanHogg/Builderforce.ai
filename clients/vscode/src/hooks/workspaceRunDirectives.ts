/**
 * A run's workspace directives (`.builderforce/` rules and hooks), assembled with nothing of the editor API: the editor
 * (`editorDirectives.ts`) binds its problem notice and its hook-trust prompt, and the pipeline bench's VSIX driver binds the same
 * assembly to a workspace with no trusted hooks.
 */

import { standardsBlock } from "@builderforce/run-context";
import * as path from "node:path";
import { createLocalShell } from "../tools/localShell";
import { createRunHooks, NO_RUN_HOOKS, type RunDirectives } from "./runHooks";
import { loadWorkspaceDirectives, readWorkspaceStandards, type WorkspaceDirectives } from "./workspaceDirectives";

export interface WorkspaceDirectivesPorts {
  /** Tell the person what was skipped in the directives (the editor: once per problem set). */
  reportProblems(root: string, loaded: WorkspaceDirectives): void;
  /** Whether the person trusts this workspace's hook commands to run. */
  commandsAllowed(loaded: WorkspaceDirectives): Promise<boolean>;
}

/** A run's rules + hooks over `root`. */
export async function workspaceRunDirectives(root: string, scope: "run" | "subagent", ports: WorkspaceDirectivesPorts): Promise<RunDirectives> {
  const [loaded, override] = await Promise.all([loadWorkspaceDirectives(root), readWorkspaceStandards(root)]);
  ports.reportProblems(root, loaded);
  const rules = [standardsBlock(override).body, loaded.rules].filter(Boolean).join("\n\n");
  if (loaded.hooks.length === 0) return { rules, hooks: NO_RUN_HOOKS };
  const shell = createLocalShell(root);
  return {
    rules,
    hooks: createRunHooks({
      hooks: loaded.hooks,
      scope,
      commandsAllowed: await ports.commandsAllowed(loaded),
      // A checkout hook carries its absolute directory; the shell takes a root-relative one.
      shell: (command, options) =>
        shell.run(command, options.cwd && path.isAbsolute(options.cwd) ? { ...options, cwd: path.relative(root, options.cwd) } : options),
    }),
  };
}
