/**
 * `workspace_add_agent_team` — THE model tool that creates an agent team (an AI workforce) inside the
 * app's container: the agents are declared in the folder's `.builderforce/builderforce.json` and their
 * briefs written beside it, and `/launch` then runs them in the Agent World.
 *
 * - No manifest in the folder: compose the standalone kit (the same as `/starter-kit <team>`).
 * - A manifest: `addKitPart` (ide-templates) merges the team into it. It is idempotent (a team already
 *   there is `unchanged`) and refuses rather than overwrites (a different agent, capability, resource or
 *   file is an `issue`; nothing is written).
 *
 * The folder, containment and write path are `/starter-kit`'s own (`composerCommands/kitFiles.ts`,
 * `workspacePort.ts`), not a second copy. The tool mutates, so it asks for approval like any other
 * mutating tool (`toolMutating`).
 */
import * as path from "node:path";
import { addKitPart, composeKit, KIT_PARTS, listAgentTeamParts, partFiles, type KitIssue } from "@builderforce/ide-templates/kits";
import { checkKitWrites, readKitFile, writeKitFiles } from "../composerCommands/kitFiles";
import { findFolderManifest, MANIFEST_PATH } from "../composerCommands/manifestLocation";
import type { ComposerWorkspacePort, WorkspaceFolderRef } from "../composerCommands/workspacePort";
import type { ToolDef } from "./fileTools";
import { toolMutating } from "./toolMutating";

export const ADD_AGENT_TEAM_TOOL = "workspace_add_agent_team";
const NEXT_STEP = "Run /launch to start the team in the Agent World.";

const fail = (error: string, extra: Record<string, unknown> = {}): string => JSON.stringify({ ok: false, error, ...extra });
const issueRow = (issue: KitIssue) => ({ code: issue.code, ...(issue.key ? { key: issue.key } : {}), message: issue.message });

const samePath = (a: string, b: string): boolean => {
  const norm = (p: string) => path.resolve(p).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
};

/** The folder the call works on: the named one, the only one, or the one the run is rooted in. */
function pickFolder(port: ComposerWorkspacePort, root: string, name: unknown): WorkspaceFolderRef | { error: string } {
  const folders = port.folders();
  if (typeof name === "string" && name.trim()) {
    const named = folders.find((folder) => folder.name === name.trim());
    return named ?? { error: `No open workspace folder is named "${name}". Open folders: ${folders.map((f) => f.name).join(", ") || "none"}.` };
  }
  if (folders.length === 1) return folders[0]!;
  if (folders.length === 0) return { name: path.basename(root), path: root };
  return folders.find((folder) => samePath(folder.path, root))
    ?? { error: `Several workspace folders are open; pass \`folder\` as one of: ${folders.map((f) => f.name).join(", ")}.` };
}

const manifestText = (manifest: unknown): string => `${JSON.stringify(manifest, null, 2)}\n`;

export interface AddAgentTeamDeps {
  /** The workspace port; default: the editor's (`vscodeWorkspacePort`, loaded when first called). */
  port?: () => Promise<ComposerWorkspacePort> | ComposerWorkspacePort;
}

async function editorPort(): Promise<ComposerWorkspacePort> {
  return (await import("../composerCommands/vscodeWorkspacePort")).vscodeWorkspacePort();
}

export function addAgentTeamToolDef(deps: AddAgentTeamDeps = {}): ToolDef {
  const teams = listAgentTeamParts();
  return {
    name: ADD_AGENT_TEAM_TOOL,
    description:
      "THE way to create an agent team, an AI workforce or agents inside the app's container: it declares the agents in the folder's .builderforce/builderforce.json (composing the kit when there is no manifest yet) and writes their briefs. Use it instead of writing agent files or manifest entries by hand. It never overwrites: a different agent, capability, resource or file of the same name is refused and reported, and adding a team that is already there is a no-op. Afterwards the user runs `/launch`, which starts the team in the Agent World. Teams: "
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
      const port = await (deps.port ?? editorPort)();
      const folder = pickFolder(port, root, args.folder);
      if ("error" in folder) return fail(folder.error);

      const agents = Object.keys(KIT_PARTS[part.id]!.manifest.agents ?? {});
      const found = await findFolderManifest(port, folder);
      let writes: Record<string, string>;
      let manifestFile = MANIFEST_PATH;
      let manifest: string | undefined;
      let unchanged = false;

      if (!found) {
        // Nothing to merge into: the standalone kit, exactly as `/starter-kit <team>` writes it.
        const kit = composeKit(part.id);
        if (kit.issues.length > 0) return fail("The kit could not be composed.", { issues: kit.issues.map(issueRow) });
        const clashes: Array<{ code: string; key: string; message: string }> = [];
        writes = {};
        for (const [file, content] of Object.entries(kit.files)) {
          const existing = await readKitFile(port, folder, file);
          if (existing === undefined) writes[file] = content;
          else if (existing !== content) clashes.push({ code: "path-conflict", key: file, message: `File "${file}" already exists with different content.` });
        }
        if (clashes.length > 0) return fail("Existing files differ from the kit's, so nothing was written.", { issues: clashes });
        unchanged = Object.keys(writes).length === 0;
      } else {
        manifestFile = found.relative;
        let parsed: unknown;
        try {
          parsed = JSON.parse((await port.readText(found.file)) ?? "");
        } catch {
          return fail(`${found.relative} is not valid JSON, so the team was not added.`);
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fail(`${found.relative} is not a JSON object, so the team was not added.`);
        const existingFiles: Record<string, string | undefined> = {};
        for (const file of Object.keys(partFiles(KIT_PARTS[part.id]!))) existingFiles[file] = await readKitFile(port, folder, file);
        const result = addKitPart({ manifest: parsed as Record<string, unknown>, existingFiles }, part.id);
        if (result.issues.length > 0) return fail("The team conflicts with what the project already has, so nothing was written.", { issues: result.issues.map(issueRow) });
        unchanged = result.unchanged;
        writes = result.writes;
        if (!unchanged && JSON.stringify(result.manifest) !== JSON.stringify(parsed)) manifest = manifestText(result.manifest);
      }

      if (unchanged) return JSON.stringify({ ok: true, team: part.id, agents, written: [], unchanged: true, next: NEXT_STEP });
      // Every path is checked before any is written: one refused path writes none.
      const toWrite = { ...writes, ...(manifest !== undefined ? { [manifestFile]: manifest } : {}) };
      const refused = await checkKitWrites(port, folder, Object.keys(toWrite));
      if (refused.length > 0) {
        return fail("A path is outside the folder or a symbolic link, so nothing was written.", { issues: refused.map((r) => ({ code: "write-refused", key: r.file, message: r.reason })) });
      }
      // Files first, the manifest last: the manifest never names a brief that is not there.
      const { written, failure } = await writeKitFiles(port, folder, toWrite);
      if (failure) return fail(`Writing stopped at ${failure.file}; run the tool again to finish.`, { written });
      return JSON.stringify({ ok: true, team: part.id, agents, written, unchanged: false, next: NEXT_STEP });
    },
  };
}
