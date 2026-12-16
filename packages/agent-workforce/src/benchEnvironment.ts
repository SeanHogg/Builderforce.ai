/**
 * benchEnvironment — the environment the pipeline bench's workforce driver hands the workforce's REAL `env.*` chokepoint
 * (`createEnvironmentToolPort`, `@seanhogg/builderforce-webcontainers/agents`, the port `browserRunTarget.ts` binds): the
 * prompt's temporary fixture copy as its file system, and a process runner that runs ONLY the prompt's `verify` command
 * (`BenchWorkdir.allows`); any other command exits 126, as a refused command does. No services, no Shield sink beyond a count.
 *
 * Node-only (the bench runs under Node): never imported by the browser entry (`browser.ts`).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { BenchWorkdir } from "@builderforce/pipeline-bench/driver-kit";
import type { EnvironmentToolPortDeps } from "@seanhogg/builderforce-webcontainers/agents";

type RuntimeProcess = ReturnType<EnvironmentToolPortDeps["runtime"]["run"]>;

/** Exit code of a command the bench does not run (the shell's "cannot execute"). */
const REFUSED_EXIT = 126;

/** A finished process with fixed output: what a refused command looks like to the port. */
function refusedProcess(command: string): RuntimeProcess {
  const output = new ReadableStream<string>({ start(controller) { controller.enqueue(`bench: "${command}" may not run here; only the prompt's verify command runs.\n`); controller.close(); } });
  return {
    pid: 0,
    combinedOutput: output,
    stdin: new WritableStream<string>(),
    wait: async () => REFUSED_EXIT,
    kill: () => undefined,
    resizeTerminal: () => undefined,
  } as unknown as RuntimeProcess;
}

/** The verify command as a real child process, its stdout and stderr interleaved. `node` is the bench's own Node. */
function childProcess(command: string, args: readonly string[], cwd: string): RuntimeProcess {
  const child = spawn(command === "node" ? process.execPath : command, [...args], { cwd, windowsHide: true });
  const exited = new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => resolve(code ?? (signal ? 128 : 1)));
  });
  const combinedOutput = new ReadableStream<string>({
    start(controller) {
      child.stdout.setEncoding("utf8").on("data", (chunk: string) => controller.enqueue(chunk));
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => controller.enqueue(chunk));
      exited.then(() => controller.close(), (error: unknown) => controller.error(error));
    },
  });
  return {
    pid: child.pid ?? 0,
    combinedOutput,
    stdin: new WritableStream<string>(),
    wait: () => exited,
    kill: (signal?: string) => { child.kill((signal ?? "SIGTERM") as NodeJS.Signals); },
    resizeTerminal: () => undefined,
  } as unknown as RuntimeProcess;
}

export interface BenchEnvironment extends EnvironmentToolPortDeps {
  /** What the port reported to the Shield (each refusal), for the driver's record. */
  readonly reports: readonly string[];
}

/** The workdir as the port's deps. The port hands every path as the VFS's absolute one (`/greet.mjs`). */
export function benchEnvironment(workdir: BenchWorkdir): BenchEnvironment {
  const onDisk = (path: string): string => join(workdir.root, path.replace(/^\/+/, ""));
  const reports: string[] = [];
  const isFile = (path: string): boolean => existsSync(onDisk(path)) && statSync(onDisk(path)).isFile();
  const isDirectory = (path: string): boolean => existsSync(onDisk(path)) && statSync(onDisk(path)).isDirectory();
  return {
    reports,
    fs: {
      isFile,
      isDirectory,
      readText: (path: string) => (isFile(path) ? readFileSync(onDisk(path), "utf8") : undefined),
      writeFile: (path: string, contents: string | Uint8Array) => {
        mkdirSync(dirname(onDisk(path)), { recursive: true });
        writeFileSync(onDisk(path), contents);
      },
      entries: (path: string) => readdirSync(onDisk(path), { withFileTypes: true })
        .map((entry) => ({ name: entry.name, kind: entry.isDirectory() ? "directory" as const : "file" as const })),
    } as EnvironmentToolPortDeps["fs"],
    runtime: {
      run: ((command: string, argsOrOptions?: unknown, maybeOptions?: unknown) => {
        const args = Array.isArray(argsOrOptions) ? (argsOrOptions as string[]) : [];
        const options = (Array.isArray(argsOrOptions) ? maybeOptions : argsOrOptions) as { cwd?: string } | undefined;
        if (!workdir.allows(command, args)) return refusedProcess([command, ...args].join(" "));
        return childProcess(command, args, onDisk(options?.cwd ?? "/"));
      }) as EnvironmentToolPortDeps["runtime"]["run"],
      // The bench environment runs no services: nothing listens.
      request: async () => undefined,
    } as unknown as EnvironmentToolPortDeps["runtime"],
    app: { applicationId: "bench", listServices: () => [] } as unknown as EnvironmentToolPortDeps["app"],
    shield: { report: (reason: string) => { reports.push(reason); } } as unknown as EnvironmentToolPortDeps["shield"],
  };
}
