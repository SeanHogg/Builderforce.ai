import { execFile, type ChildProcessWithoutNullStreams } from "node:child_process";
import { hostLog } from "../host/hostLog";

/** Ends a process AND the processes it started (Windows: `taskkill /T`); injected in tests. */
export type TreeKiller = (pid: number) => Promise<void>;

/** `taskkill /pid <pid> /T /F`: on Windows `child.kill()` ends only `cmd.exe`, leaving the `npx` / `node` it started running. */
export const taskkillTree: TreeKiller = (pid) =>
  new Promise<void>((resolve, reject) => {
    execFile("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true }, (error) => (error ? reject(error) : resolve()));
  });

/**
 * Stop an agent process for good: end its stdin (a well-behaved agent exits on EOF), destroy its pipes, and kill it - on Windows
 * the whole tree, since the launcher is `cmd.exe` and the agent its grandchild. A kill that fails is reported, not swallowed.
 */
export function stopProcess(
  child: Pick<ChildProcessWithoutNullStreams, "pid" | "kill" | "stdin" | "stdout" | "stderr">,
  options: { platform?: NodeJS.Platform; killTree?: TreeKiller; log?: (line: string) => void } = {},
): void {
  const { platform = process.platform, killTree = taskkillTree, log = hostLog } = options;
  for (const stream of [child.stdin, child.stdout, child.stderr]) {
    try {
      if (stream === child.stdin) stream.end();
      stream.destroy();
    } catch (error) {
      log(`[acp runtime] closing a pipe of process ${child.pid ?? "?"} failed: ${String(error)}`);
    }
  }
  if (platform === "win32" && child.pid !== undefined) {
    killTree(child.pid).catch((error: unknown) => {
      log(`[acp runtime] taskkill of process ${child.pid} failed: ${String(error)}`);
      child.kill();
    });
    return;
  }
  child.kill();
}
