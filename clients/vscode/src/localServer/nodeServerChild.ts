/**
 * The Node side of the local model server: spawning `bfi serve`, asking whether a pid is
 * alive, and whether a path is a file. Kept apart from `serverControl.ts` so the
 * ownership rules there stay free of `child_process`.
 */
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { hostLog } from "../host/hostLog";
import type { ServerChild } from "./serverControl";

const STDERR_TAIL_CHARS = 2_000;

export function spawnServerChild(binary: string, args: readonly string[]): ServerChild {
  const proc = spawn(binary, [...args], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  let exit: { code: number | null; error?: string } | undefined;
  let stderr = "";
  proc.stderr?.setEncoding("utf8");
  proc.stderr?.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-STDERR_TAIL_CHARS);
  });
  proc.on("error", (error) => {
    exit = { code: null, error: error.message };
  });
  proc.on("exit", (code) => {
    exit ??= { code };
  });
  return {
    pid: proc.pid,
    kill: () => {
      if (!exit) proc.kill();
    },
    exited: () => exit,
    stderrTail: () => stderr,
  };
}

/** Whether a process with `pid` exists. EPERM means it exists but belongs to someone else. */
export function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export async function isFile(candidate: string): Promise<boolean> {
  try {
    return (await fs.stat(candidate)).isFile();
  } catch (error) {
    // Absent is the normal answer for a candidate; anything else is still "not usable here".
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") hostLog(`[bfi] could not check ${candidate}: ${(error as Error).message}`);
    return false;
  }
}
