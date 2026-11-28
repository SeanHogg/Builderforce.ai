/**
 * What to run to record traces for one target: the command, its arguments and environment, and (vitest) the wrapper config
 * to write first. Pure: the paths of the recorder's built files and the run id come in, nothing is read or run here.
 * The project's own `test` script is run as it is (its flags and environment setup stay); the recorder rides in through the
 * environment (and, for vitest, one `--config` that wraps the project's own config: appended when the script passes none,
 * substituted for the script's own otherwise, because vitest refuses two), so no project file changes.
 */

import { createHash } from "node:crypto";
import { isAbsolute, join, resolve } from "node:path";
import { TRACE_DIR } from "@builderforce/agent-tools/knowledge";
import { slashPath, toFileUrl } from "../traceRecorder/paths";
import { vitestWrapperConfig } from "../traceRecorder/vitestWrapper";
import { PARTS_DIR } from "./mergeRecording";
import { scriptConfigOf, withScriptConfig, type TracePackageManager, type TraceTarget } from "./traceTargets";

/** The recorder's built files in the extension (`out/`). */
export interface RecorderFiles { preload: string; vitestPlugin: string; setup: string }

export const RECORDER_FILES = { preload: "traceRecorderPreload.mjs", vitestPlugin: "traceRecorderVitest.mjs", setup: "traceRecorderSetup.mjs" } as const;

/** Where the generated wrapper configs live: under the trace folder (ignored by version control), never in node_modules. */
export const RECORDER_DIR = ".recorder";

export interface TraceCommand {
  command: string;
  args: string[];
  /** When set, the whole command line to run in the shell (`command` and `args` are then only its first word and the rest, for display). */
  shellLine?: string;
  env: Record<string, string>;
  /** A file to write before the command runs (and to delete when the recording ends). */
  writes?: { path: string; text: string };
}

/**
 * The package managers' launchers. On Windows a shell finds `npm.cmd` / `pnpm.cmd` / `yarn.cmd` (the shims that forward
 * `--` and every argument); the PowerShell `.ps1` shims a bare `npm` can resolve to swallow the `--`. bun ships real executables.
 */
const launcher = (manager: TracePackageManager, platform: NodeJS.Platform): string =>
  platform === "win32" && manager !== "bun" ? `${manager}.cmd` : manager;

/** `<pm> test`: the package's own script; bun runs a script as `bun run test`. */
const TEST: Record<TracePackageManager, string[]> = { npm: ["test"], pnpm: ["test"], yarn: ["test"], bun: ["run", "test"] };

/** Runs a binary of the project (the first word of its script) with the package manager's own PATH. */
const EXEC: Record<TracePackageManager, { bin: string; args: string[] }> = {
  npm: { bin: "npm", args: ["exec", "--"] },
  pnpm: { bin: "pnpm", args: ["exec"] },
  yarn: { bin: "yarn", args: ["exec"] },
  bun: { bin: "bunx", args: [] },
};

/** How a package manager hands extra arguments to the script: npm needs `--`; pnpm, yarn and bun forward what follows the script name. */
const FORWARD: Record<TracePackageManager, string[]> = { npm: ["--"], pnpm: [], yarn: [], bun: [] };

/** Leading `NAME=value` words of a script (a POSIX shell's environment prefix), split from the rest. */
function splitEnvPrefix(script: string): { prefix: string; rest: string } {
  const m = /^((?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*)([\s\S]*)$/.exec(script.trim());
  return { prefix: m?.[1] ?? "", rest: m?.[2] ?? script };
}

export interface TraceCommandInput {
  target: TraceTarget;
  rootPath: string;
  runId: string;
  files: RecorderFiles;
  /** The environment's own `NODE_OPTIONS`, kept in front of ours. */
  nodeOptions?: string | undefined;
  /** vitest: the absolute path of the project's own resolved `vitest/config`. */
  vitestConfigModule?: string | undefined;
  /** The OS the command is built for (default: this one): Windows launches the package managers' `.cmd` shims. */
  platform?: NodeJS.Platform | undefined;
}

/** The folder the recorder's per-process files of one recording are written to. */
export const partsDirOf = (rootPath: string, runId: string): string => join(rootPath, TRACE_DIR, PARTS_DIR, runId);

/** The wrapper config of one package. */
export const wrapperConfigPath = (rootPath: string, packageDir: string): string =>
  join(rootPath, TRACE_DIR, RECORDER_DIR, `${createHash("sha1").update(slashPath(packageDir)).digest("hex").slice(0, 12)}.vitest.config.mjs`);

export function traceCommandFor({ target, rootPath, runId, files, nodeOptions, vitestConfigModule, platform = process.platform }: TraceCommandInput): TraceCommand {
  const env: Record<string, string> = {
    BUILDERFORCE_TRACE_ROOT: rootPath,
    BUILDERFORCE_TRACE_DIR: partsDirOf(rootPath, runId),
    BUILDERFORCE_TRACE_RUN: runId,
    // A test script that watches (or asks) never ends; CI mode runs once and exits.
    CI: "1",
    FORCE_COLOR: "0",
  };
  const manager = target.packageManager;
  const command = launcher(manager, platform);
  if (target.runner === "vitest") {
    if (!vitestConfigModule) throw new Error("vitest needs its resolved config module");
    const own = scriptConfigOf(target.testScript);
    const userConfig = own ? (isAbsolute(own) ? own : resolve(target.dir, own)) : target.vitestConfig;
    const config = wrapperConfigPath(rootPath, target.dir);
    const writes = { path: config, text: vitestWrapperConfig({ userConfig, vitestConfigModule, pluginModule: files.vitestPlugin, setupModule: files.setup }) };
    if (own) {
      // vitest THROWS on two `--config`: the script's own is replaced by the wrapper (which wraps it), and the script's command
      // (its env prefix, cross-env, flags) runs as written through the package manager's exec, so its binaries are on the PATH.
      const { prefix, rest } = platform === "win32" ? { prefix: "", rest: target.testScript.trim() } : splitEnvPrefix(target.testScript);
      const exec = EXEC[manager];
      const bin = platform === "win32" && manager !== "bun" ? `${exec.bin}.cmd` : exec.bin;
      const shellLine = `${prefix}${[bin, ...exec.args].join(" ")} ${withScriptConfig(rest, config)}`;
      return { command: bin, args: [...exec.args, withScriptConfig(rest, config)], shellLine, env, writes };
    }
    return { command, args: [...TEST[manager], ...FORWARD[manager], "--config", config], env, writes };
  }
  const preload = `--import=${toFileUrl(files.preload)}`;
  env.NODE_OPTIONS = nodeOptions ? `${nodeOptions} ${preload}` : preload;
  return { command, args: [...TEST[manager]], env };
}
