/**
 * benchWorkdir — the prompt's fixture as a throwaway workspace: a temporary COPY of `src/suite/fixtures/<fixture>/`, so a surface's
 * PRODUCTION tools (edit, write, run) act on it and never on the suite's own fixture (pipeline-bench §4). Every driver that runs
 * file tools runs them here; `allows` is the one rule for which command a surface may run in it (the prompt's own `verify`, and
 * nothing else), and `verify` runs that command once the run is over.
 *
 * `node:*` is loaded lazily, so the kit itself stays platform-free for the Brain-path drivers that never open a workdir.
 */

import type { BenchPrompt } from "./contract.js";
import { messageOf } from "./errors.js";

/**
 * Where the prompt sample lives (`src/suite/`, with its `fixtures/`): located ONCE, here, for the suite runner's loader and the
 * workdir's fixtures alike. A URL, so this module stays free of a static `node:*` import.
 */
export const BENCH_SUITE_URL = new URL("./suite/", import.meta.url);

/** How long the prompt's `verify` may run before it is stopped and reported. */
const VERIFY_TIMEOUT_MS = 60_000;

/** Where the suite's fixtures live: `src/suite/fixtures/<fixture>/` (contract `BenchPrompt.fixture`), with a trailing slash. */
export function benchFixtureRoot(prompt: Pick<BenchPrompt, "fixture">): string {
  const url = new URL(`./fixtures/${prompt.fixture}/`, BENCH_SUITE_URL);
  const path = decodeURIComponent(url.pathname);
  // A Windows file URL's path is `/C:/...`: the drive letter leads.
  return /^\/[A-Za-z]:\//.test(path) ? path.slice(1) : path;
}

export interface BenchWorkdir {
  /** The copy's absolute path (no trailing slash). */
  readonly root: string;
  /** Whether `command` (with `args`) is the prompt's `verify` command: the ONLY command a surface may run in the copy. */
  allows(command: string, args?: readonly string[]): boolean;
  /**
   * Run the prompt's `verify` in the copy: passed or not, or undefined when the prompt has none. A verify that outlives its
   * timeout is killed, then reported as an error (never as a pass or a fail).
   */
  verify(): Promise<boolean | undefined>;
  /** Measure the run's engineering-standards ledger on the copy (into the suite runner's scope, when one is open), then remove it. */
  dispose(): Promise<void>;
}

/** One command line, whitespace collapsed, so `node  verify.mjs` and `node verify.mjs` are the same command. */
const commandLine = (parts: readonly string[]): string => parts.join(" ").trim().split(/\s+/).join(" ");

/** The exit code of a failed child process, or undefined when it never ran (a missing binary is an error, not a failed verify). */
const exitCodeOf = (error: unknown): number | undefined => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "number" ? code : undefined;
};

/** Copy the prompt's fixture to a fresh temporary directory. A fixture that does not exist is an error, never an empty workspace. */
export async function benchWorkdir(
  prompt: Pick<BenchPrompt, "id" | "fixture" | "accept">,
  options: { verifyTimeoutMs?: number } = {},
): Promise<BenchWorkdir> {
  const verifyTimeoutMs = options.verifyTimeoutMs ?? VERIFY_TIMEOUT_MS;
  const [{ cp, mkdtemp, rm, stat }, { tmpdir }, { join }] = await Promise.all([import("node:fs/promises"), import("node:os"), import("node:path")]);
  const source = benchFixtureRoot(prompt);
  const fixture = await stat(source).catch((error: unknown) => {
    if ((error as { code?: unknown } | null)?.code === "ENOENT") throw new Error(`bench fixture "${prompt.fixture}" (prompt ${prompt.id}) does not exist`);
    throw error;
  });
  if (!fixture.isDirectory()) throw new Error(`bench fixture "${prompt.fixture}" (prompt ${prompt.id}) is not a directory`);
  const root = await mkdtemp(join(tmpdir(), `bench-${prompt.fixture}-`));
  await cp(source, root, { recursive: true });
  const verifyLine = prompt.accept.verify ? commandLine([prompt.accept.verify]) : undefined;

  return {
    root,
    allows: (command, args = []) => verifyLine !== undefined && commandLine([command, ...args]) === verifyLine,
    async verify() {
      if (!verifyLine) return undefined;
      const [program, ...args] = verifyLine.split(" ");
      // The suite's checks are node scripts; any other program would be a new dependency of the bench, refused here.
      if (program !== "node") throw new Error(`bench verify "${verifyLine}" is not a node script`);
      const { execFile } = await import("node:child_process");
      return new Promise<boolean>((resolve, reject) => {
        // `timeout` kills the child when it is reached; the callback then reports it as the timeout it was.
        execFile(process.execPath, args, { cwd: root, windowsHide: true, timeout: verifyTimeoutMs, killSignal: "SIGKILL" }, (error) => {
          if (!error) return resolve(true);
          if ((error as { killed?: unknown }).killed === true) {
            return reject(new Error(`bench verify "${verifyLine}" did not finish within ${verifyTimeoutMs} ms and was stopped`));
          }
          if (exitCodeOf(error) !== undefined) return resolve(false);
          reject(error);
        });
      });
    },
    async dispose() {
      try {
        // The run's engineering-standards ledger is measured on the copy before it goes (informational; `standardsScope.ts`).
        await (await import("./standardsScope.js")).recordWorkdirStandards(source, root);
      } catch (error) {
        // error-logging: informational measurement; reported here, and the copy is still removed and the run kept.
        console.error(`[pipeline-bench] the run's engineering-standards ledger could not be loaded: ${messageOf(error)}`);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  };
}
