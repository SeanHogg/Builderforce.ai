/**
 * `workspace_add_agent_team` — THE model tool that creates an agent team (an AI workforce) inside the
 * app's container: the agents are declared in the folder's `.builderforce/builderforce.json` and their
 * briefs written beside it, and `workspace_launch_app` (or the person's `/launch`) then opens them in the Agent World.
 *
 * - `applyAgentTeam` (ide-templates, the same use case as the web's `canvas_add_agent_team`) merges the team
 *   into the manifest. No manifest in the folder: the base is what `/launch` detects there (so the app's
 *   services are kept), else a minimal v1 manifest; the kit's README is never written. It is idempotent (a
 *   team already there is `unchanged`) and refuses rather than overwrites (a different agent, capability,
 *   resource or file is an `issue`; nothing is written). This file keeps only the I/O.
 *
 * The folder, containment and write path are `/starter-kit`'s own (`composerCommands/kitFiles.ts`,
 * `workspacePort.ts`), not a second copy. The tool mutates, so it asks for approval like any other
 * mutating tool (`toolMutating`).
 */
import { agentTeamFiles, applyAgentTeam, listAgentTeamParts, type KitIssue } from "@builderforce/ide-templates/kits";
import { messageOf } from "../shared/messageOf";
import { checkKitWrites, readKitFile, writeKitFiles } from "../composerCommands/kitFiles";
import { findFolderManifest, MANIFEST_PATH } from "../composerCommands/manifestLocation";
import type { ComposerWorkspacePort } from "../composerCommands/workspacePort";
import type { ToolDef } from "./fileTools";
import { toolMutating } from "./toolMutating";
import { editorWorkspacePort, pickToolFolder } from "./toolFolder";
import { ADD_AGENT_TEAM_TOOL, LAUNCH_APP_TOOL } from "./agentTeamToolNames";

export { ADD_AGENT_TEAM_TOOL };
export const ADD_AGENT_TEAM_NEXT_STEP =
  `Next, call \`${LAUNCH_APP_TOOL}\` for this folder to open the launcher (it asks the person's approval; the person can also type /launch); then tell them to review the team's grants in the Agent World and press "Accept and activate", then "Start the workforce".`;

const fail = (error: string, extra: Record<string, unknown> = {}): string => JSON.stringify({ ok: false, error, ...extra });
const issueRow = (issue: KitIssue) => ({ code: issue.code, ...(issue.key ? { key: issue.key } : {}), message: issue.message });

export interface AddAgentTeamDeps {
  /** The workspace port; default: the editor's (`vscodeWorkspacePort`, loaded when first called). */
  port?: () => Promise<ComposerWorkspacePort> | ComposerWorkspacePort;
  /** The manifest `/launch` would detect in a folder with none (its services); undefined when nothing is recognised. Default: the editor's (`detectWorkspaceManifest`). */
  detect?: (folderPath: string) => Promise<Record<string, unknown> | undefined>;
}

/** `/launch`'s own detection (`detectManifest.ts`) over the folder's bounded file read (`workspaceFiles.ts`), loaded when first needed. */
async function editorDetect(folderPath: string): Promise<Record<string, unknown> | undefined> {
  const [{ readWorkspaceFiles }, { detectManifest }, { logLine }] = await Promise.all([
    import("../composerCommands/workspaceFiles"),
    import("@builderforce/app-detect"),
    import("../diagnostics/errorReporter"),
  ]);
  const files = await readWorkspaceFiles(folderPath, (error, relative) => logLine(`[add-agent-team] app detection skipped ${relative} in ${folderPath}: ${messageOf(error)}`));
  const detected = detectManifest(files);
  return detected.recognised ? (detected.manifest as unknown as Record<string, unknown>) : undefined;
}

export function addAgentTeamToolDef(deps: AddAgentTeamDeps = {}): ToolDef {
  const teams = listAgentTeamParts();
  return {
    name: ADD_AGENT_TEAM_TOOL,
    description:
      "THE way to create an agent team, an AI workforce or agents inside the app's container: it declares the agents in the folder's .builderforce/builderforce.json (composing the kit when there is no manifest yet) and writes their briefs. Use it instead of writing agent files or manifest entries by hand. It never overwrites: a different agent, capability, resource or file of the same name is refused and reported, and adding a team that is already there is a no-op. Afterwards call `" + LAUNCH_APP_TOOL + "` (or the user types `/launch`) to open the launcher, where the person accepts the team's grants in the Agent World. Teams: "
      + teams.map((team) => `${team.id} (${team.label})`).join("; ") + ".",
    parameters: {
      type: "object",
      properties: {
        team: { type: "string", enum: teams.map((team) => team.id), description: "Which agent team to add." },
        folder: { type: "string", description: "The workspace folder's name, when several folders are open. Omit otherwise." },
      },
      required: ["team"],
    },
    mutating: toolMutating(ADD_AGENT_TEAM_TOOL, { mutates: true }),
    execute: async (args, root) => {
      const part = teams.find((team) => team.id === args.team || team.aliases.includes(String(args.team)));
      if (!part) return fail(`Unknown team "${String(args.team)}". Teams: ${teams.map((team) => team.id).join(", ")}.`);
      const port = await (deps.port ?? editorWorkspacePort)();
      const folder = pickToolFolder(port, root, args.folder);
      if ("error" in folder) return fail(folder.error);

      const found = await findFolderManifest(port, folder);
      const manifestFile = found?.relative ?? MANIFEST_PATH;
      // No manifest: the base is what `/launch` detects in the folder (its services kept), else a minimal v1 manifest. The kit's README is never written.
      const currentText = found ? (await port.readText(found.file)) ?? "" : undefined;
      const baseManifest = found ? undefined : await (deps.detect ?? editorDetect)(folder.path) ?? { version: 1, name: folder.name, services: {} };
      const existingFiles: Record<string, string | undefined> = {};
      for (const file of agentTeamFiles(part.id)) existingFiles[file] = await readKitFile(port, folder, file);

      const result = applyAgentTeam({ manifestText: currentText, ...(baseManifest ? { baseManifest } : {}), existingFiles, team: part.id });
      if (result.invalidManifest === "json") return fail(`${manifestFile} is not valid JSON, so the team was not added.`);
      if (result.invalidManifest === "object") return fail(`${manifestFile} is not a JSON object, so the team was not added.`);
      if (result.issues.length > 0) return fail("The team conflicts with what the project already has, so nothing was written.", { issues: result.issues.map(issueRow) });
      const { agents, unchanged } = result;

      if (unchanged) return JSON.stringify({ ok: true, team: part.id, agents, written: [], unchanged: true, next: ADD_AGENT_TEAM_NEXT_STEP });
      // Every path is checked before any is written: one refused path writes none.
      const toWrite = { ...result.writes, ...(result.manifestText !== undefined ? { [manifestFile]: result.manifestText } : {}) };
      const refused = await checkKitWrites(port, folder, Object.keys(toWrite));
      if (refused.length > 0) {
        return fail("A path is outside the folder or a symbolic link, so nothing was written.", { issues: refused.map((r) => ({ code: "write-refused", key: r.file, message: r.reason })) });
      }
      // Files first, the manifest last: the manifest never names a brief that is not there.
      const { written, failure } = await writeKitFiles(port, folder, toWrite);
      if (failure) return fail(`Writing stopped at ${failure.file}; run the tool again to finish.`, { written });
      return JSON.stringify({ ok: true, team: part.id, agents, written, unchanged: false, next: ADD_AGENT_TEAM_NEXT_STEP });
    },
  };
}
