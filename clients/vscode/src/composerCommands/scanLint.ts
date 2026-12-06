import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";

interface LintFile {
  filePath: string;
  messages: { ruleId: string | null; message: string; line?: number; fix?: unknown; fatal?: boolean }[];
}

export type LintScan = { files: LintFile[] } | { error: string };

export async function scanLint(root: string, fix = false, excludes: readonly string[] = [], workspace = root): Promise<LintScan> {
  let current = root;
  let cli: string;
  for (;;) {
    cli = path.join(current, "node_modules", "eslint", "bin", "eslint.js");
    try {
      await access(cli);
      break;
    } catch {
      if (current === workspace || path.dirname(current) === current) return { error: cli };
      current = path.dirname(current);
    }
  }
  const args = [cli, ".", "--format", "json",
    ...excludes.flatMap(dir => ["--ignore-pattern", path.relative(root, dir).split(path.sep).join("/") + "/**"]),
    ...(fix ? ["--fix"] : [])];
  let stdout: string;
  try {
    ({ stdout } = await promisify(execFile)(process.execPath, args, {
      cwd: root, windowsHide: true, encoding: "utf8", timeout: 180000, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    }));
  } catch (err) {
    const failure = err as { code?: unknown; stdout?: string; stderr?: string; message: string };
    // ESLint returns 1 when the report contains violations, 2 for configuration/runtime failures.
    if (failure.code !== 1 || !failure.stdout) return { error: (failure.stderr || failure.message).slice(0, 1200) };
    stdout = failure.stdout;
  }
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (!Array.isArray(parsed) || !parsed.every(f => typeof f?.filePath === "string" &&
      Array.isArray(f.messages) && f.messages.every((m: LintFile["messages"][number]) => typeof m?.message === "string"))) {
      return { error: "ESLint JSON" };
    }
    // Drop source text and fix replacements before collecting the next package's results.
    const files: LintFile[] = parsed.map(({ filePath, messages }: LintFile) => ({
      filePath, messages: messages.map(({ ruleId, message, line, fix, fatal }) => ({
        ruleId, message, line, fix: !!fix, fatal,
      })),
    }));
    return { files };
  } catch {
    return { error: "ESLint JSON" };
  }
}

/** Compare occurrence counts per file, rule and message. Line numbers move when fixes remove lines. */
export function clearedLint(before: LintScan, after: LintScan): number | undefined {
  if ("error" in before || "error" in after) return undefined;
  const counts = new Map<string, number>();
  // An ignored, deleted or unparsable file cannot demonstrate that a rule cleared.
  const comparable = new Set(after.files.filter(f => !f.messages.some(m => m.fatal)).map(f => f.filePath));
  for (const [result, sign] of [[before, 1], [after, -1]] as const) {
    for (const file of result.files) {
      if (!comparable.has(file.filePath)) continue;
      for (const message of file.messages) {
        const key = JSON.stringify([file.filePath, message.ruleId, message.message]);
        counts.set(key, (counts.get(key) ?? 0) + sign);
      }
    }
  }
  return Array.from(counts.values()).reduce((sum, count) => sum + Math.max(0, count), 0);
}
