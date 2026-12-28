/**
 * The composer commands' composition root in the extension host (PRD 31 §W11): the
 * registry for the current workspace, the four executors bound to the editor, and the
 * folder launchers — ONE per extension, closed on deactivate (`closeComposerLaunchers`,
 * awaited by `deactivate`; `context.subscriptions` as the fallback).
 *
 * The chat surface asks it two things: the `/help` model for the `/` menu's Actions tab
 * (`init`), and the start of an answer to a composer line before any run starts (`composer.input`, brain-embedded's `startComposerJob`).
 */
import * as path from "node:path";
import { existsSync } from "node:fs";
import * as vscode from "vscode";
import { getApiKey } from "../gateway/gateway";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { caTrustCheckCommand, caTrustCommand, createLocalLauncher, type LauncherReport } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { admitLaunchManifest } from "./admitLaunchManifest";
import { createLauncherApprovalBridge } from "./launcherAgents/launcherApprovalBridge";
import { opensAgentWorld } from "./launcherAgents/worldReport";
import { launcherSourceOptions } from "./launcherAgents/sourceFetch";
import { vsixPlatformFetch } from "./launcherAgents/platformFetch";
import { linkedProject } from "../knowledge/knowledgeService";
import { launcherLogSinks } from "./launcherDiagnostics";
import { vsixForwardAi } from "./aiRelay";
import { watchComposerHelp } from "./helpRefresh";
import { ensureLauncherTrust, trustCommandRunner, type CaTrustDecision, type LauncherTrustDeps } from "./launcherTrust";
import { logLine } from "../diagnostics/errorReporter";
import { detectWorkspaceManifest, writeRefusedMapper, LAUNCH_COMMAND_ID, LOC_COMMAND_ID, SCAN_COMMAND_ID, SCAN_FIX_COMMAND_ID, MANIFEST_COMMAND_ID, MANIFEST_INIT_ACTION, MANIFEST_MOVE_ACTION, STARTER_KIT_COMMAND_ID, locExecutor, manifestInitExecutor, type ReadFolderFiles, MANIFEST_READ_ORDER, manifestMoveExecutor, starterKitExecutor } from "@builderforce/composer-commands";
import { actionExecutor, classifyComposerLine, replyToComposerLine, type ComposerCommandExecutor, type ComposerCommandsInit, type ComposerOutcome, type ComposerStarted } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { FolderLaunchers } from "./folderLaunchers";
import type { ComposerCommandText } from "@builderforce/composer-commands";
import { composerCommandText } from "./labels";
import { launchExecutor } from "./launch";
import { nodeCodeSizePort } from "../runDelta/codeSizeNodePort";
import { measureCodeSize } from "@builderforce/agent-tools";
import { launcherPageLabels } from "./launcherLabels";
import { launcherPlugins } from "./launcherAgents/launcherPlugins";
import { integratedBrowser, openUrlVerbatim } from "./openExternal";
import { folderManifestWatchers } from "./folderManifestWatchers";
import { messageOf } from "../shared/messageOf";
import { registerManifestPreview, vscodeWorkspacePort } from "./vscodeWorkspacePort";
import { readWorkspaceFiles } from "./workspaceFiles";
import { folderEnvironments, launchEnvironmentChoices, workspaceRegistry } from "./workspaceRegistry";

export interface ComposerCommandHost {
  /** The `/help` model for the `/` menu's Actions tab. */
  init(): Promise<ComposerCommandsInit>;
  /**
   * Classify a composer line (registry only) and, for a command, START answering it: the line is not a
   * command, or `reply` settles when the command finishes (it may wait on the person). Never reaches a model.
   */
  begin(text: string): Promise<ComposerStarted>;
  /** `begin`, awaited to the end: for callers that want the finished reply in one answer (the IDE command `builderforce.workspace.runComposerCommand`). */
  handle(text: string): Promise<ComposerOutcome>;
  /**
   * The help model, recomputed: a workspace folder was added/removed or a folder's
   * manifest was created/changed/deleted (`helpRefresh.ts`).
   */
  readonly onDidChangeHelp: vscode.Event<ComposerCommandsInit>;
}

/**
 * Where the launcher's browser assets ship inside the VSIX: `esbuild.mjs` copies the
 * runtime package's `dist/assets.js` and `dist/launcher/{index.html,page.js,chunks/,launcher.css}`
 * here (`out/` ships; `node_modules/` does not).
 */
export const LAUNCHER_DIST_DIR = ["out", "bfwc"] as const;

/** Where a launch's page reports go beyond the diagnostics folder: the Agent World hub reads its workforce's (`agentWorld/agentWorldSources.ts`). Set once at activation. */
let reportSink: ((report: LauncherReport) => void) | undefined;
export function setLauncherReportSink(sink: ((report: LauncherReport) => void) | undefined): void {
  reportSink = sink;
}

/** Where the launcher keeps its local CA (in the extension's global storage, one per machine). */
const LAUNCHER_CA_DIR = "launcher-ca";
/** The recorded trust decision, per CA fingerprint (`launcherTrust.ts`). */
const CA_TRUST_STATE_KEY = "builderforce.launcher.caTrusted";

const execFileAsync = promisify(execFile);

function launcherTrustDeps(ctx: vscode.ExtensionContext, text: ComposerCommandText): LauncherTrustDeps {
  return {
    text,
    plan: (ca) => caTrustCommand(ca),
    checkCommand: (ca) => caTrustCheckCommand(ca),
    decision: {
      get: () => ctx.globalState.get<CaTrustDecision>(CA_TRUST_STATE_KEY),
      set: async (decision) => { await ctx.globalState.update(CA_TRUST_STATE_KEY, decision); },
    },
    ask: async (message, trust, skip) => {
      const answer = await vscode.window.showInformationMessage(message, { modal: true }, trust, skip);
      return answer === trust ? "trust" : answer === skip ? "skip" : undefined;
    },
    // The tool by absolute path, an argument array, in the CA store directory — never a shell, never the workspace as cwd.
    exec: trustCommandRunner(execFileAsync),
    report: (error, step) => logLine(step === "check"
      ? `[composer] the launcher certificate check could not run: ${messageOf(error)}`
      : `[composer] the launcher certificate could not be trusted: ${messageOf(error)}`),
  };
}

/** Recompute the help model when a folder or a folder's manifest changes; dispose with the extension. */
function watchHelp(ctx: vscode.ExtensionContext, init: () => Promise<ComposerCommandsInit>, publish: (help: ComposerCommandsInit) => void): void {
  ctx.subscriptions.push(watchComposerHelp({
    onFoldersChanged: (listener) => vscode.workspace.onDidChangeWorkspaceFolders(listener),
    manifestEvents: folderManifestWatchers(MANIFEST_READ_ORDER),
    folderRoots: () => (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
    recompute: init,
    publish,
    report: (error) => logLine(`[composer] the / menu could not be refreshed: ${messageOf(error)}`),
  }));
}

/** Detection's file read: an unreadable subdirectory or file is reported and left out, never the end of detection. */
const readFolderFiles: ReadFolderFiles = (root) =>
  readWorkspaceFiles(root, (error, relative) => logLine(`[composer] app detection skipped ${relative} in ${root}: ${messageOf(error)}`));

/** The IDE command that runs one composer line through the host (`handle`) — registered in `extension.ts`. */
export const RUN_COMPOSER_COMMAND = "builderforce.workspace.runComposerCommand";

/** Every host's launchers, so `deactivate` can await their close (`closeComposerLaunchers`). */
const allLaunchers = new Set<FolderLaunchers>();

/** Close every launcher this extension started; `deactivate` awaits it so no loopback server outlives the editor. */
export async function closeComposerLaunchers(): Promise<void> {
  await Promise.all([...allLaunchers].map((launchers) =>
    launchers.closeAll((error) => logLine(`[composer] a launcher failed to close: ${messageOf(error)}`))));
}

/**
 * Whether a launcher this extension started is running (or starting) for the folder or page at `target` — what a
 * second `/launch` would reopen rather than start. Asked by the `workspace_launch_app` tool, so it never launches twice.
 */
export async function composerLaunchHeld(target: string): Promise<boolean> {
  for (const launchers of allLaunchers) if (await launchers.held([target])) return true;
  return false;
}

const hosts = new WeakMap<vscode.ExtensionContext, ComposerCommandHost>();

export function composerCommandHost(ctx: vscode.ExtensionContext): ComposerCommandHost {
  const existing = hosts.get(ctx);
  if (existing) return existing;
  const port = vscodeWorkspacePort();
  const launchers = new FolderLaunchers(port.realPath, {
    read: (key) => ctx.workspaceState.get<number>('launcher.port.' + key),
    save: (key, value) => ctx.workspaceState.update('launcher.port.' + key, value),
  });
  allLaunchers.add(launchers);
  const show = registerManifestPreview(ctx.subscriptions);
  const bundledDotnet = vscode.Uri.joinPath(ctx.extensionUri, "preview-dotnet").fsPath;
  const dotnetBundleDir = existsSync(path.join(bundledDotnet, "manifest.json")) ? bundledDotnet : undefined;
  const distDir = vscode.Uri.joinPath(ctx.extensionUri, ...LAUNCHER_DIST_DIR).fsPath;
  const caDir = path.join(ctx.globalStorageUri.fsPath, LAUNCHER_CA_DIR);
  // The fallback when `deactivate` did not run first; a second close of a closed registry is a no-op.
  ctx.subscriptions.push({ dispose: () => void closeComposerLaunchers() });
  // Detected once for the session (the first `/launch` asks VS Code), not per command.
  const editorBrowser = integratedBrowser(
    { getCommands: (filterInternal) => vscode.commands.getCommands(filterInternal), executeCommand: (command, url) => vscode.commands.executeCommand(command, url) },
    (error) => logLine(`[composer] VS Code's integrated browser could not be detected: ${messageOf(error)}`),
  );

  // Never fails the `init` frame it rides in: a registry that cannot be built is reported and the tab is empty.
  const registryFor = async (text: ReturnType<typeof composerCommandText>) =>
    workspaceRegistry(port, text, logLine, { signedIn: !!await getApiKey(ctx.secrets), signedInLabel: text.signedInLabel, signedOutLabel: text.signedOutLabel });
  const init = async (): Promise<ComposerCommandsInit> => {
    try {
      return { help: (await registryFor(composerCommandText())).help() };
    } catch (error) {
      logLine(`[composer] the command registry could not be built: ${messageOf(error)}`);
      return { help: { entries: [] } };
    }
  };
  const helpChanged = new vscode.EventEmitter<ComposerCommandsInit>();
  ctx.subscriptions.push(helpChanged);
  watchHelp(ctx, init, (help) => helpChanged.fire(help));

  // Load the knowledge graph and test extractors only when a scan is actually invoked.
  const scan = (text: ComposerCommandText, fix: boolean): ComposerCommandExecutor => async (args, context) => {
    const { scanExecutor } = await import("./scan");
    return scanExecutor(ctx.secrets, port, text, fix)(args, context);
  };

  /** One executor per command, worded for the editor's language at the time of the call. */
  const accountExecutor = (command: string, text: ReturnType<typeof composerCommandText>): ComposerCommandExecutor => async () => {
    await vscode.commands.executeCommand(command);
    return { kind: "text", tone: "info", lines: [await getApiKey(ctx.secrets) ? text.signedInLabel : text.signedOutLabel] };
  };
  const executorsFor = (text: ReturnType<typeof composerCommandText>): Record<string, ComposerCommandExecutor> => ({
    login: accountExecutor("builderforce.signIn", text),
    logout: accountExecutor("builderforce.signOut", text),
    [SCAN_COMMAND_ID]: scan(text, false),
    [SCAN_FIX_COMMAND_ID]: scan(text, true),
    [LOC_COMMAND_ID]: locExecutor({ port, text, measure: (root, scope) => measureCodeSize(nodeCodeSizePort(root), { scope }), report: logLine }),
    [STARTER_KIT_COMMAND_ID]: starterKitExecutor({ port, text }),
    [MANIFEST_COMMAND_ID]: actionExecutor({
      [MANIFEST_INIT_ACTION]: manifestInitExecutor({ port, text, readFiles: readFolderFiles, detect: detectWorkspaceManifest, show }),
      [MANIFEST_MOVE_ACTION]: manifestMoveExecutor({ port, text }),
    }),
    [LAUNCH_COMMAND_ID]: launchExecutor({
      port,
      text,
      launchers,
      // The page's own strings in the editor's language, worded when the launcher starts.
      start: async (request) => {
        const admitted = await admitLaunchManifest(request, text);
        // Live sources (Hacker News) are read by this host, only from the manifest's own enabled sources' hosts.
        const projectId = linkedProject()?.id?.toString();
        const approvals = createLauncherApprovalBridge(projectId);
        const launcher = await createLocalLauncher({ ...admitted, ...launcherSourceOptions(admitted), ...launcherLogSinks(logLine),
          distDir, dotnetBundleDir, tls: { storeDir: caDir }, labels: launcherPageLabels(),
          forwardAi: vsixForwardAi(ctx.secrets), workforceStateApplicationId: approvals.applicationId,
          platformFetch: approvals.relay(vsixPlatformFetch(ctx.secrets, undefined, projectId)),
          onReport: (report) => {
            if (opensAgentWorld(report)) {
              void vscode.commands.executeCommand("builderforce.openVisualization").then(undefined, (error: unknown) => {
                logLine(`[launcher] Agent World could not open: ${messageOf(error)}`);
              });
            } else reportSink?.(approvals.report(report));
          },
          plugins: launcherPlugins(distDir, logLine, undefined, projectId, approvals.applicationId),
        }).catch(error => { approvals.close(); throw error; });
        return { ...launcher, close: async () => { approvals.close(); await launcher.close(); } };
      },
      trust: (ca, force) => ensureLauncherTrust(ca, launcherTrustDeps(ctx, text), force),
      openExternal: openUrlVerbatim((target) => vscode.env.openExternal(target)),
      editorBrowser,
      readFiles: readFolderFiles,
      detect: detectWorkspaceManifest,
      // One folder's own environments judge a name for that folder; with none given, every open folder's.
      environments: async (folder) => (folder
        ? folderEnvironments(port, folder, logLine)
        : (await launchEnvironmentChoices(port, text, logLine)).map((choice) => choice.value)),
    }),
  });

  const host: ComposerCommandHost = {
    init,
    onDidChangeHelp: helpChanged.event,
    begin: async (line) => {
      // Worded per call: the editor's language is read when the person types, not at activation.
      const text = composerCommandText();
      const registry = await registryFor(text);
      const parsed = classifyComposerLine(line, registry);
      if (!parsed.handled) return parsed;
      const reply = replyToComposerLine(parsed.input, { registry, text, executors: executorsFor(text), mapError: writeRefusedMapper(text) }).then((answer) => {
        // Reported, never only shown: the reply carries the failure to the person, the channel keeps it.
        // (Only the first line — a launch reply's link carries its token and is never logged.)
        if (answer.kind === "text" && answer.tone === "error") {
          logLine(`[composer] ${line.trim().split(/\s+/)[0]}: ${answer.lines[0] ?? ""}`);
        }
        return answer;
      });
      return { handled: true, reply };
    },
    handle: async (line) => {
      const started = await host.begin(line);
      return started.handled ? { handled: true, reply: await started.reply } : started;
    },
  };
  hosts.set(ctx, host);
  return host;
}
