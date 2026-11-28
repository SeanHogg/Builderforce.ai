/** The editor behind {@link TraceRecording}: a `vscode.Task` for the run, a QuickPick for several packages, workspaceState for the remembered pick. */

import { readdir, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import * as vscode from "vscode";
import { log } from "../knowledgeService";
import { nodeMergeFs, nodeTraceFs } from "./nodeTraceFs";
import { recordingFiles, type Liveness } from "./recordingFiles";
import { RECORDER_FILES } from "./traceCommand";
import type { RecordingPorts, RunningRecording } from "./traceRecording";
import { findTraceTargets, type TraceTarget } from "./traceTargets";

const TASK_TYPE = "builderforce.recordTraces";
const rememberedKey = (rootId: string): string => `builderforce.traceTarget.${rootId}`;

/** The task definition contributed as `taskDefinitions` in package.json (`builderforce.recordTraces`). */
interface RecordTaskDefinition { rootId: string; rootPath: string; runId: string; wrapper?: string }

const isOurs = (task: vscode.Task): boolean => task.definition.type === TASK_TYPE;
const definitionOf = (task: vscode.Task): RecordTaskDefinition => task.definition as unknown as RecordTaskDefinition;
const runOf = (task: vscode.Task): RunningRecording => {
  const { rootId, rootPath, runId, wrapper } = definitionOf(task);
  return { rootId, rootPath, runId, wrapper };
};

/** Whether another extension host (or this one) is still alive: signal 0 only tests the pid (EPERM = exists, not ours). */
function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** The newest modification time of the files in a folder; null when it has none (or is not there). */
async function newestMs(dir: string): Promise<number | null> {
  let newest: number | null = null;
  try {
    for (const name of await readdir(dir)) {
      const { mtimeMs } = await stat(join(dir, name));
      if (newest === null || mtimeMs > newest) newest = mtimeMs;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return newest;
}

const hostLiveness: Liveness = { pid: process.pid, alive: pidAlive, newestMs, now: () => Date.now() };

/** The package's own `vitest/config` (its ESM entry: `config.cjs` is what `require` resolves, `config.js` what the wrapper imports), resolved from the package (so it is the version the project runs); null when it is not installed. */
function resolveVitestConfig(packageDir: string): string | null {
  try {
    return createRequire(join(packageDir, "package.json")).resolve("vitest/config").replace(/config\.cjs$/, "config.js");
  } catch {
    return null;
  }
}

export function vscodeRecordingPorts(ctx: vscode.ExtensionContext): RecordingPorts {
  const out = (file: string): string => ctx.asAbsolutePath(`out/${file}`);
  const executionOf = (rootId: string): vscode.TaskExecution | undefined =>
    vscode.tasks.taskExecutions.find((e) => isOurs(e.task) && definitionOf(e.task).rootId === rootId);
  return {
    findTargets: (rootPath) => findTraceTargets(nodeTraceFs, rootPath, log),
    async pick(targets: TraceTarget[], rememberedRel) {
      const items = targets.map((target) => ({
        label: target.rel || ".",
        description: target.rel === rememberedRel ? `${target.runner} · ${vscode.l10n.t("last used")}` : target.runner,
        target,
      }));
      const picked = await vscode.window.showQuickPick(items, {
        title: vscode.l10n.t("Record traces"),
        placeHolder: vscode.l10n.t("Choose the package whose tests to run"),
      });
      return picked?.target;
    },
    remembered: {
      get: (rootId) => ctx.workspaceState.get<string>(rememberedKey(rootId)),
      set: async (rootId, rel) => { await ctx.workspaceState.update(rememberedKey(rootId), rel); },
    },
    resolveVitestConfig,
    async start({ rootId, rootPath, runId, cwd, command, args, shellLine, env, writes }) {
      const definition: RecordTaskDefinition & { type: string } = { type: TASK_TYPE, rootId, rootPath, runId, ...(writes ? { wrapper: writes.path } : {}) };
      const options = { cwd, env };
      const execution = shellLine !== undefined ? new vscode.ShellExecution(shellLine, options) : new vscode.ShellExecution(command, args, options);
      const task = new vscode.Task(definition, vscode.TaskScope.Workspace, vscode.l10n.t("Record traces"), "BuilderForce", execution);
      task.presentationOptions = { reveal: vscode.TaskRevealKind.Silent };
      await vscode.tasks.executeTask(task);
    },
    stop(rootId) {
      const execution = executionOf(rootId);
      if (!execution) return false;
      execution.terminate();
      return true;
    },
    running: (): RunningRecording[] => vscode.tasks.taskExecutions.filter((e) => isOurs(e.task)).map((e) => runOf(e.task)),
    onStart(cb) {
      const started = vscode.tasks.onDidStartTask((e) => { if (isOurs(e.execution.task)) cb(runOf(e.execution.task)); });
      return () => started.dispose();
    },
    removeFile: nodeMergeFs.remove,
    onEnd(cb) {
      const rootOf = (task: vscode.Task): string | undefined => (isOurs(task) ? definitionOf(task).rootId : undefined);
      /** Exit codes seen before their task's end (cleared when that end is handled). */
      const exits = new Map<string, number>();
      const exited = vscode.tasks.onDidEndTaskProcess((e) => {
        const id = rootOf(e.execution.task);
        if (!id) return;
        if (e.exitCode !== undefined) exits.set(id, e.exitCode);
        cb(id, e.exitCode);
      });
      // The task's end can be announced BEFORE its process's exit: it waits one macrotask for that exit, and a code that comes
      // later still reaches the recording. A task stopped before its process began never reports one: it still ends the recording.
      const ended = vscode.tasks.onDidEndTask((e) => {
        const id = rootOf(e.execution.task);
        if (!id) return;
        setTimeout(() => { const code = exits.get(id); exits.delete(id); cb(id, code); }, 0);
      });
      return () => { exited.dispose(); ended.dispose(); };
    },
    writeFile: nodeMergeFs.writeText,
    report: log,
    store: recordingFiles(nodeMergeFs, log, hostLiveness),
    files: { preload: out(RECORDER_FILES.preload), vitestPlugin: out(RECORDER_FILES.vitestPlugin), setup: out(RECORDER_FILES.setup) },
    nodeOptions: () => process.env.NODE_OPTIONS,
    now: () => new Date(),
  };
}
