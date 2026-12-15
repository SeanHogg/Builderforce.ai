import { mkdir, open, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import * as vscode from "vscode";
import { writeRefusal } from "../composerCommands/writeContainmentFs";
import { messageOf } from "../shared/messageOf";
import type { AgentWorldConnectId } from "../panels/agentWorldFrames";
import { AGENT_WORLD_INBOX_GLOB, AGENT_WORLD_INBOX_SEGMENTS } from "./claudeHookReport";
import { connectAgentSource, type ConnectFs } from "./connectAgentSource";

/** The editor's side of Connect (`connectAgentSource.ts`) and of the Claude Code hook's inbox. */

/** The first open folder on disk: where the hooks are written and the inbox is watched. */
function firstFileFolder(): vscode.WorkspaceFolder | undefined {
  return vscode.workspace.workspaceFolders?.find(({ uri }) => uri.scheme === "file");
}

async function checkWorkspaceFile(path: string): Promise<void> {
  const root = firstFileFolder()?.uri.fsPath;
  if (!root || !vscode.workspace.isTrusted || await writeRefusal(path, root)) {
    throw new Error(vscode.l10n.t("The Agent World file must be inside the trusted workspace without symbolic links."));
  }
}

const nodeFs: ConnectFs = {
  async readText(path) {
    await checkWorkspaceFile(path);
    try {
      return await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  },
  async writeText(path, text) {
    await checkWorkspaceFile(path);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text, "utf8");
  },
};

/** The Connect menu's action: confirm, connect, and tell the person what happened. */
export async function connectAgentSourceInEditor(ctx: vscode.ExtensionContext, id: AgentWorldConnectId): Promise<void> {
  const confirmLabel = vscode.l10n.t("Connect");
  const outcome = await connectAgentSource(id, {
    trusted: () => vscode.workspace.isTrusted,
    workspaceRoot: () => firstFileFolder()?.uri.fsPath,
    extensionPath: ctx.extensionPath,
    fs: nodeFs,
    confirm: async (file) => (await vscode.window.showWarningMessage(
      vscode.l10n.t("Connect Claude Code to the Agent World? BuilderForce will add hooks to {0}. Claude Code runs them on every prompt and tool call in this workspace.", file),
      { modal: true },
      confirmLabel,
    )) === confirmLabel,
  });
  switch (outcome.kind) {
    case "untrusted":
      void vscode.window.showWarningMessage(vscode.l10n.t("Trust this workspace to connect an agent to the Agent World."));
      return;
    case "no-workspace":
      void vscode.window.showInformationMessage(vscode.l10n.t("Open a folder to connect Claude Code to the Agent World."));
      return;
    case "cancelled":
      return;
    case "registered":
      void vscode.window.showInformationMessage(vscode.l10n.t("The BuilderForce Workspace MCP server offers the world_report tool: an agent connected to it can report into the Agent World."));
      return;
    case "unparsable":
      void vscode.window.showErrorMessage(vscode.l10n.t("{0} could not be read as settings, so it was left unchanged: {1}", outcome.file, outcome.reason));
      return;
    case "connected":
      void vscode.window.showInformationMessage(outcome.changed
        ? vscode.l10n.t("Claude Code is connected to the Agent World. Start a new Claude Code session in this workspace to see it.")
        : vscode.l10n.t("Claude Code is already connected to the Agent World."));
      return;
  }
}

/**
 * Pure: the complete lines in `chunk` (read from the inbox at some offset) and how many bytes they took. A trailing partial
 * line is left for the next read: the hook may be mid-write.
 */
export function inboxLines(chunk: Buffer): { lines: string[]; consumed: number } {
  const end = chunk.lastIndexOf(0x0a);
  if (end < 0) return { lines: [], consumed: 0 };
  const lines = chunk.subarray(0, end).toString("utf8").split("\n").map((line) => line.trim()).filter((line) => line !== "");
  return { lines, consumed: end + 1 };
}

/** The most bytes read in one chunk. */
const INBOX_READ_MAX = 1024 * 1024;

/**
 * Watch the first folder's Agent World inbox (written by the Claude Code hook) and feed each new line to `report` (the hub's
 * `report`, which checks it with `mapWorldReport`). Reads only the bytes after the remembered offset (from 0 again when the
 * file shrank); starts at the file's current end, so an old session's lines are not replayed. Only in a trusted workspace.
 */
export function watchAgentWorldInbox(report: (raw: unknown) => void, log: (line: string) => void): vscode.Disposable {
  let watcher: vscode.Disposable | undefined;
  const start = (): void => {
    watcher?.dispose();
    watcher = undefined;
    const folder = firstFileFolder();
    if (!vscode.workspace.isTrusted || !folder) return;
    const file = join(folder.uri.fsPath, ...AGENT_WORLD_INBOX_SEGMENTS);
    let offset: number | undefined;
    let previousSize = 0;
    let skipping = false;
    let stopped = false;
    let draining = Promise.resolve();
    const sizeOf = async (): Promise<number> => {
      try {
        return (await stat(file)).size;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
        throw error;
      }
    };
    const drain = async (): Promise<void> => {
      if (stopped) return;
      await checkWorkspaceFile(file);
      const size = await sizeOf();
      // First look: start at the end. Shrunk (the hook started the file over): read it from the start.
      const shrank = size < previousSize;
      previousSize = size;
      if (shrank) skipping = false;
      const from = offset === undefined ? size : shrank ? 0 : offset;
      offset = from;
      if (size === from) return;
      const handle = await open(file, "r");
      try {
        const buffer = Buffer.alloc(Math.min(size - from, INBOX_READ_MAX));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, from);
        if (stopped) return;
        const chunk = buffer.subarray(0, bytesRead);
        const skip = skipping ? chunk.indexOf(0x0a) + 1 : 0;
        const { lines, consumed } = inboxLines(chunk.subarray(skip));
        if (skip) skipping = false;
        offset = from + skip + consumed;
        if (offset === from && bytesRead === INBOX_READ_MAX) {
          // One line longer than a whole read would hold the inbox forever: skip past it.
          offset = from + bytesRead;
          if (!skipping) log("[agent world] an inbox line longer than 1 MB was skipped");
          skipping = true;
        }
        for (const line of lines) {
          let parsed: unknown;
          try {
            parsed = JSON.parse(line);
          } catch {
            log("[agent world] a malformed inbox line was skipped");
            continue;
          }
          report(parsed);
        }
        if (offset > from && from + bytesRead < size) queue();
      } finally {
        await handle.close();
      }
    };
    const queue = (): void => {
      draining = draining.then(drain).catch((error: unknown) => {
        // error-logging: retain the last offset and retry on the next file event.
        log(`[agent world] the inbox could not be read: ${messageOf(error)}`);
      });
    };
    // The offset starts at the file's current end.
    queue();
    const fsWatcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, AGENT_WORLD_INBOX_GLOB));
    watcher = vscode.Disposable.from(fsWatcher, fsWatcher.onDidCreate(queue), fsWatcher.onDidChange(queue), fsWatcher.onDidDelete(queue),
      { dispose: () => { stopped = true; } });
  };
  start();
  const subscriptions = [
    vscode.workspace.onDidGrantWorkspaceTrust(start),
    vscode.workspace.onDidChangeWorkspaceFolders(start),
  ];
  return { dispose: () => { watcher?.dispose(); for (const s of subscriptions) s.dispose(); } };
}
