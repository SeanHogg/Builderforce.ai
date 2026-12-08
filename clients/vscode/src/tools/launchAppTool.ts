/**
 * `workspace_launch_app` — the model tool that launches the app in a workspace folder (or a folder inside it): it runs
 * `/launch "<folder>"` through the composer host (`composerCommands/host.ts`, the IDE command `RUN_COMPOSER_COMMAND`),
 * so the launch, its trust question, its browser choice and its ONE-launcher-per-folder rule are `/launch`'s own
 * (`launch.ts`), never a second copy.
 *
 * - The tool mutates (it starts a local server and opens a page), so it asks for approval like any mutating tool.
 * - A launcher already running for the folder is said, never started twice (`composerLaunchHeld`).
 * - When the manifest declares agents, the launcher page's Agent World shows a grant review
 *   (`launcherAgents/plugin.ts`, `awaitGrantAcceptance`): nothing runs until a person accepts and starts the
 *   workforce, and the result tells the model so — it cannot press those buttons.
 * - The launch reply's link carries the launch token and is never put in the result.
 */
import * as path from "node:path";
import { LAUNCH_COMMAND_ID } from "../composerCommands/entries";
import { quoteCommandArg } from "../composerCommands/launchTarget";
import { findFolderManifest } from "../composerCommands/manifestLocation";
import type { ComposerOutcome } from "../composerCommands/reply";
import type { ComposerWorkspacePort, WorkspaceFolderRef } from "../composerCommands/workspacePort";
import { messageOf } from "../shared/messageOf";
import { ADD_AGENT_TEAM_TOOL, LAUNCH_APP_TOOL } from "./agentTeamToolNames";
import type { ToolDef } from "./fileTools";
import { editorWorkspacePort, pickToolFolder } from "./toolFolder";
import { toolMutating } from "./toolMutating";

export { LAUNCH_APP_TOOL };

/** What a person does in the launcher before an agent team does anything (the Agent World's own button labels). */
export const GRANT_REVIEW_STEPS =
  "The launcher page opened. Its Agent World shows a review of what the agent team asks for (its grants): a person must press \"Accept and activate\", then \"Start the workforce\". Every external action then waits for a person's approval. Nothing is running until the person does this, and you cannot press these buttons: tell the person to.";
const NO_AGENTS = `The launcher page opened with the app. The manifest declares no agents, so there is no Agent World; to add an agent team, call \`${ADD_AGENT_TEAM_TOOL}\` and launch again.`;

const fail = (error: string, extra: Record<string, unknown> = {}): string => JSON.stringify({ ok: false, error, ...extra });

export interface LaunchAppDeps {
  /** The workspace port; default: the editor's (`vscodeWorkspacePort`). */
  port?: () => Promise<ComposerWorkspacePort> | ComposerWorkspacePort;
  /** Run one composer line, as typed (`/launch "<path>"`); default: the composer host's IDE command. */
  runComposerLine?: (line: string) => Promise<ComposerOutcome>;
  /** Whether a launcher is already running (or starting) for the path; default: the composer host's (`composerLaunchHeld`). */
  launched?: (target: string) => Promise<boolean>;
}

async function editorRunComposerLine(line: string): Promise<ComposerOutcome> {
  const [vscode, { RUN_COMPOSER_COMMAND }] = await Promise.all([import("vscode"), import("../composerCommands/host")]);
  return vscode.commands.executeCommand<ComposerOutcome>(RUN_COMPOSER_COMMAND, line);
}

async function editorLaunched(target: string): Promise<boolean> {
  return (await import("../composerCommands/host")).composerLaunchHeld(target);
}

/** The directory to launch: the folder itself, or `relative` inside it (never outside). */
function launchDirectory(folder: WorkspaceFolderRef, relative: unknown): WorkspaceFolderRef | { error: string } {
  if (typeof relative !== "string" || !relative.trim() || relative.trim() === ".") return folder;
  const directory = path.resolve(folder.path, relative.trim());
  const inside = path.relative(folder.path, directory);
  if (inside.startsWith("..") || path.isAbsolute(inside)) {
    return { error: `\`path\` must be a folder inside the workspace folder "${folder.name}"; "${relative}" is not.` };
  }
  return { name: path.basename(directory) || folder.name, path: directory };
}

/** The agents the folder's manifest declares (none when there is no manifest or it cannot be read). */
async function declaredAgents(port: ComposerWorkspacePort, folder: WorkspaceFolderRef): Promise<string[]> {
  try {
    const found = await findFolderManifest(port, folder);
    if (!found) return [];
    const manifest = JSON.parse((await port.readText(found.file)) ?? "") as { agents?: unknown };
    return manifest.agents && typeof manifest.agents === "object" && !Array.isArray(manifest.agents) ? Object.keys(manifest.agents) : [];
  } catch {
    return [];
  }
}

export function launchAppToolDef(deps: LaunchAppDeps = {}): ToolDef {
  return {
    name: LAUNCH_APP_TOOL,
    description:
      "Launch the app in a workspace folder (or a folder inside it) in the local launcher — the same as the person typing `/launch`. "
      + `Use it after \`${ADD_AGENT_TEAM_TOOL}\` when the person wants the agent team run, or whenever they ask to launch, run or preview the app. `
      + "It asks the person's approval. When the manifest declares agents, the launcher's Agent World shows a review of the team's grants: nothing runs until a person presses \"Accept and activate\", then \"Start the workforce\", and every external action waits for a person — tell them so. "
      + "A launcher already running for the folder is not started again. Never use the platform's runtime.workforce_* tools from VS Code.",
    parameters: {
      type: "object",
      properties: {
        folder: { type: "string", description: "The workspace folder's name, when several folders are open. Omit otherwise." },
        path: { type: "string", description: "A folder inside the workspace folder to launch, relative to it (e.g. \"apps/web\"). Omit to launch the workspace folder." },
      },
    },
    mutating: toolMutating(LAUNCH_APP_TOOL, { mutates: true }),
    execute: async (args, root) => {
      const port = await (deps.port ?? editorWorkspacePort)();
      const folder = pickToolFolder(port, root, args.folder);
      if ("error" in folder) return fail(folder.error);
      const target = launchDirectory(folder, args.path);
      if ("error" in target) return fail(target.error);
      const agents = await declaredAgents(port, target);
      const agentNext = agents.length > 0 ? GRANT_REVIEW_STEPS : NO_AGENTS;

      if (await (deps.launched ?? editorLaunched)(target.path)) {
        return JSON.stringify({
          ok: true, launched: false, alreadyRunning: true, folder: target.name, agents,
          next: `The launcher for "${target.name}" is already running, so it was not launched again; the person can type /launch to reopen its page. ${agentNext}`,
        });
      }

      const quoted = quoteCommandArg(target.path);
      if (quoted === undefined) return fail(`The folder path cannot be passed to /launch (it has both kinds of quote): ${target.path}`);
      let outcome: ComposerOutcome;
      try {
        outcome = await (deps.runComposerLine ?? editorRunComposerLine)(`/${LAUNCH_COMMAND_ID} ${quoted}`);
      } catch (error) {
        return fail(`The launch could not run: ${messageOf(error)}`);
      }
      if (!outcome.handled) return fail("The /launch command is not available in this editor.");
      const { reply } = outcome;
      // A launcher that started has a link (kept out of the result: it carries the launch token); without one nothing launched.
      if (reply.kind !== "text" || !reply.link) {
        return fail("The launcher did not start; the launcher's reply, in the person's language, is in `reply`.", { reply: reply.kind === "text" ? reply.lines : [] });
      }
      // Started, but a step after it failed (the certificate, the browser): the reply says which; the person's own `/launch` reopens it with its link.
      const problems = reply.tone === "error"
        ? { problems: reply.lines, problemNext: "The launcher started but a step after it failed (see `problems`); the person can type /launch to reopen the page." }
        : {};
      return JSON.stringify({ ok: true, launched: true, folder: target.name, agents, ...problems, next: agentNext });
    },
  };
}
