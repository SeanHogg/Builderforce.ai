/**
 * The typecheck tier of the verifier (PRD 45 §4.4 typecheck.ts): the OWNING
 * package's declared typecheck script, run through `runSandboxVerify` behind VSIX
 * `VerifyShell` / `VerifySandbox` ports — the plan FILTERED to typecheck scripts
 * ONLY (the full tier never runs the package's whole test suite; `targetedTests.ts`
 * runs only the changed file's own tests).
 *
 * The shell port runs through the host's real process runner (`execRunner`), which
 * returns the REAL process exit code — never one parsed out of the model's output —
 * and takes an argument array, never a shell string (Windows `.cmd` shims are launched
 * there, for the package managers only). A command that does not finish within its
 * budget is exit 124 — recorded "unavailable", never "pass" (OD-3).
 */

import * as path from "path";
import { runSandboxVerify, type VerifySandbox } from "@builderforce/agent-run";
import { commandRecord } from "@builderforce/agent-tools/run-guards";
export { VERIFY_BUDGET_MS } from "@builderforce/agent-run";
import type { CheckRecord } from "./types";
import { DID_NOT_FINISH, execRunner, type Argv, type Runner } from "./execRunner";

/** The sandbox's clone, as the caller reads it (`runSandboxVerify`'s `VerifySandbox`). */
export type VerifySandboxLike = VerifySandbox;

/** The ONE bounded shell every verify tier runs through: an argument array, never a shell string. */
export interface VerifyShellLike {
  runFor(argv: Argv, timeoutMs: number): Promise<{ exitCode?: number; tail?: string }>;
}

/** A planned script command (`pnpm run typecheck`) as argv; null when a word is not a plain token. */
function argvOf(command: string): Argv | null {
  const words = command.trim().split(/\s+/);
  return words.length && words.every((w) => /^[\w@.:/=+-]+$/.test(w)) ? words : null;
}

/** The shell port `runSandboxVerify` calls: the host's real process runner, exit code real. */
export function vsixVerifyShell(cwd: string, runner: Runner = execRunner): VerifyShellLike {
  return {
    runFor: (argv, timeoutMs) => runner(argv, { cwd, timeout: timeoutMs }),
  };
}

/** The sandbox port: reads the owning package's package.json and the lockfile probe. */
export function vsixVerifySandbox(pkgDir: string, readFile: (p: string) => Promise<string | null>): VerifySandboxLike {
  return {
    read: (p) => readFile(path.join(pkgDir, p)),
    list: async (glob) => ((await readFile(path.join(pkgDir, glob))) !== null ? [glob] : []),
  };
}

/**
 * The package's OWN declared checks (`runSandboxVerify`), the plan filtered to
 * typecheck scripts only, the REAL exit codes becoming the records. A command that
 * cannot launch is a failure (exit 1), never a pass; one the budget cannot fit is
 * exit 124 (`DID_NOT_FINISH`) — recorded "unavailable", not "pass" (OD-3).
 */
export async function runTypecheckVerify(
  sandbox: VerifySandboxLike,
  shell: VerifyShellLike,
  opts?: { now?: () => number; budgetMs?: number },
): Promise<CheckRecord[]> {
  const now = opts?.now ?? Date.now;
  let tail: string | undefined;
  const { results } = await runSandboxVerify(sandbox, {
    async runFor(command, timeoutMs) {
      const argv = argvOf(command);
      if (!argv) return { exitCode: DID_NOT_FINISH };
      const result = await shell.runFor(argv, timeoutMs);
      tail = result.tail;
      return result;
    },
  }, now, { scope: "typecheck", ...(opts?.budgetMs !== undefined ? { budgetMs: opts.budgetMs } : {}) });
  // The shared planner selects at most one of typecheck and type-check.
  return results.map(result => commandRecord("typecheck", result.command, { ...result, ...(tail ? { tail } : {}) }, now()));
}
