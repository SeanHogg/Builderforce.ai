/**
 * A run's workspace directives (`.builderforce/` rules and hooks), assembled with nothing of the editor API: the editor
 * (`editorDirectives.ts`) binds its problem notice and its hook-trust prompt, and the pipeline bench's VSIX driver binds the same
 * assembly to a workspace with no trusted hooks.
 */

import * as path from "node:path";
import { singleFlight } from "../shared/singleFlight";
import { createLocalShell } from "../tools/localShell";
import { createRunHooks, NO_RUN_HOOKS, type RunDirectives } from "./runHooks";
import { loadWorkspaceDirectives, readWorkspaceStandards, type WorkspaceDirectives } from "./workspaceDirectives";

// A sibling can join the disk read, never the decision to trust commands.
const readWorkspace = singleFlight<[WorkspaceDirectives, string | undefined]>();

export interface WorkspaceDirectivesPorts {
  /** Tell the person what was skipped in the directives (the editor: once per problem set). */
  reportProblems(root: string, loaded: WorkspaceDirectives): void;
  /** Whether the person trusts this workspace's hook commands to run. */
  commandsAllowed(loaded: WorkspaceDirectives): Promise<boolean>;
}

/**
 * A run's rules + hooks over `root`, and the workspace's own standards text (`.builderforce/standards.md`). The standards are NOT
 * folded into the rules: the opening adds them only to a run that can change code (`assembleOpening`), and a code or review
 * sub-agent gets them by role (`prepareChildStart`), so no run reads them twice and a chat-only run reads none.
 */
export async function workspaceRunDirectives(root: string, scope: "run" | "subagent", ports: WorkspaceDirectivesPorts): Promise<RunDirectives> {
  const [loaded, standardsOverride] = await readWorkspace(root, () =>
    Promise.all([loadWorkspaceDirectives(root), readWorkspaceStandards(root)]));
  ports.reportProblems(root, loaded);
  const rules = loaded.rules;
  const standards = standardsOverride ? { standardsOverride } : {};
  if (loaded.hooks.length === 0) return { rules, hooks: NO_RUN_HOOKS, ...standards };
  const shell = createLocalShell(root);
  return {
    rules,
    ...standards,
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
