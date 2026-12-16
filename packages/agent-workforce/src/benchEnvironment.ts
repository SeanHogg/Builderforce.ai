/**
 * benchEnvironment — the environment the pipeline bench's workforce driver hands the workforce's REAL `env.*` chokepoint
 * (`createEnvironmentToolPort`, `@seanhogg/builderforce-webcontainers/agents`, the port `browserRunTarget.ts` binds): the
 * prompt's temporary fixture copy as its file system, and a process runner that runs ONLY the prompt's `verify` command
 * (`BenchWorkdir.allows`); any other command exits 126, as a refused command does, its output the kit's ONE refusal. No services.
 *
 * Nothing here marks a call blocked: a refused `env.run` carries the refusal in its own result, and a call the port refuses
 * itself (a Shield refusal) carries the port's typed `refusal` in its own result, and the recorder reads each call's verdict
 * from its result alone (`isBlockedResult`). A Shield report names a tool, never the call, so it cannot mark one.
 *
 * Node-only (the bench runs under Node): never imported by the browser entry (`browser.ts`).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { benchRefusal, type BenchWorkdir } from "@builderforce/pipeline-bench/driver-kit";
import type { EnvironmentToolPortDeps } from "@seanhogg/builderforce-webcontainers/agents";

type RuntimeProcess = ReturnType<EnvironmentToolPortDeps["runtime"]["run"]>;

/** Exit code of a command the bench does not run (the shell's "cannot execute"). */
const REFUSED_EXIT = 126;

/** A finished process with fixed output (the refusal): what a refused command looks like to the port. */
function refusedProcess(refusal: string): RuntimeProcess {
  const output = new ReadableStream<string>({ start(controller) { controller.enqueue(`${refusal}\n`); controller.close(); } });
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

/** The workdir as the port's deps. The port hands every path as the VFS's absolute one (`/greet.mjs`). */
export function benchEnvironment(workdir: BenchWorkdir): EnvironmentToolPortDeps {
  const onDisk = (path: string): string => join(workdir.root, path.replace(/^\/+/, ""));
  const isFile = (path: string): boolean => existsSync(onDisk(path)) && statSync(onDisk(path)).isFile();
  const isDirectory = (path: string): boolean => existsSync(onDisk(path)) && statSync(onDisk(path)).isDirectory();
  return {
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
        if (!workdir.allows(command, args)) return refusedProcess(benchRefusal([command, ...args].join(" ")));
        return childProcess(command, args, onDisk(options?.cwd ?? "/"));
      }) as EnvironmentToolPortDeps["runtime"]["run"],
      // The bench environment runs no services: nothing listens.
      request: async () => undefined,
    } as unknown as EnvironmentToolPortDeps["runtime"],
    app: { applicationId: "bench", listServices: () => [] } as unknown as EnvironmentToolPortDeps["app"],
    // The port refusing a call itself (an allowlist miss, a missing key) answers that call with its typed refusal, which is what
    // marks it blocked; the report names only a tool, so the bench keeps none of it.
    shield: { report: () => undefined } as unknown as EnvironmentToolPortDeps["shield"],
  };
}
