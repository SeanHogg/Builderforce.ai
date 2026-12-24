/**
 * `builderforce.localModels.startServer` / `builderforce.localModels.stopServer`: run the
 * local engine (`bfi serve`) as a server other tools on this machine can use, and say
 * where to point them. The rules (ownership, the announcement wait) are in
 * `serverControl.ts`; this is the editor's face of them.
 */
import * as os from "node:os";
import * as vscode from "vscode";
import { surfaceError } from "../diagnostics/errorReporter";
import { readBfiAnnouncement } from "../gateway/gateway";
import { messageOf } from "../shared/messageOf";
import { resolveBfiBinary } from "./bfiBinary";
import { localServerUrls, localServerUrlsClipboard } from "./localServerUrls";
import { isFile, isPidAlive, spawnServerChild } from "./nodeServerChild";
import { createLocalServerControl, type LocalServerControl, type StartResult, type StopResult } from "./serverControl";

export const START_LOCAL_SERVER_COMMAND = "builderforce.localModels.startServer";
export const STOP_LOCAL_SERVER_COMMAND = "builderforce.localModels.stopServer";
export const BFI_RELEASES_URL = "https://github.com/SeanHogg/builderforce-inference/releases";

function nodeLocalServerControl(): LocalServerControl {
  return createLocalServerControl({
    resolveBinary: () =>
      resolveBfiBinary({ appRoot: vscode.env.appRoot, homedir: os.homedir(), env: process.env, platform: process.platform, isFile }),
    spawn: spawnServerChild,
    readAnnouncement: readBfiAnnouncement,
    isAlive: isPidAlive,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  });
}

async function showRunning(port: number): Promise<void> {
  const urls = localServerUrls(port);
  const copy = vscode.l10n.t("Copy");
  const picked = await vscode.window.showInformationMessage(
    vscode.l10n.t("The local model server is running. Point other tools on this machine at {0} (OpenAI- and Anthropic-style tools) or {1} (Ollama-style tools).", urls.openAi, urls.ollama),
    copy,
  );
  if (picked !== copy) return;
  await vscode.env.clipboard.writeText(
    localServerUrlsClipboard(urls, { openAi: vscode.l10n.t("OpenAI- and Anthropic-style tools"), ollama: vscode.l10n.t("Ollama-style tools") }),
  );
  void vscode.window.showInformationMessage(vscode.l10n.t("Copied the local model server addresses."));
}

async function showNoBinary(): Promise<void> {
  const open = vscode.l10n.t("Open the releases page");
  const picked = await vscode.window.showWarningMessage(
    vscode.l10n.t("The local engine (bfi) is not on this machine. Install Synapse, the desktop app, which includes it, or download bfi from its releases page."),
    open,
  );
  if (picked === open) await vscode.env.openExternal(vscode.Uri.parse(BFI_RELEASES_URL));
}

async function presentStart(result: StartResult): Promise<void> {
  switch (result.kind) {
    case "running":
      return showRunning(result.port);
    case "no-binary":
      return showNoBinary();
    case "stopped":
      // Stop was asked for while this start was under way; Stop already said so.
      return;
    case "failed":
      surfaceError(new Error(result.error), `command:${START_LOCAL_SERVER_COMMAND}`, vscode.l10n.t("Could not start the local model server: {0}", result.error));
      return;
  }
}

function presentStop(result: StopResult): void {
  switch (result.kind) {
    case "stopped":
      void vscode.window.showInformationMessage(vscode.l10n.t("Stopped the local model server."));
      return;
    case "not-running":
      void vscode.window.showInformationMessage(vscode.l10n.t("No local model server is running."));
      return;
    case "foreign":
      void vscode.window.showInformationMessage(
        result.pid === undefined
          ? vscode.l10n.t("The local model server was started outside this window, so it was left running.")
          : vscode.l10n.t("The local model server was started outside this window (process {0}), so it was left running.", String(result.pid)),
      );
      return;
  }
}

/** Register both commands; the server this window started stops when the window does. */
export function registerLocalServer(context: vscode.ExtensionContext, control: LocalServerControl = nodeLocalServerControl()): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(START_LOCAL_SERVER_COMMAND, async () => {
      try {
        const result = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: vscode.l10n.t("Starting the local model server…") },
          () => control.start(),
        );
        await presentStart(result);
      } catch (error) {
        surfaceError(error, `command:${START_LOCAL_SERVER_COMMAND}`, vscode.l10n.t("Could not start the local model server: {0}", messageOf(error)));
      }
    }),
    vscode.commands.registerCommand(STOP_LOCAL_SERVER_COMMAND, () => {
      try {
        presentStop(control.stop());
      } catch (error) {
        surfaceError(error, `command:${STOP_LOCAL_SERVER_COMMAND}`, vscode.l10n.t("Could not stop the local model server: {0}", messageOf(error)));
      }
    }),
    { dispose: () => control.dispose() },
  );
}
