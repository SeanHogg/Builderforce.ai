import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

const REASON_MARKER = "error-logging:";

/** Bundled files that oxlint ignores (.oxlintrc.json ignorePatterns). */
const BUNDLES = new Set([
  "src/auto-reply/reply/export-html/template.js",
  "src/canvas-host/a2ui/a2ui.bundle.js",
]);

/** Whitespace, `// line` and `/* block *\/` comments: a body that does nothing. */
const COMMENTS_ONLY = String.raw`(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*`;
const CATCH_COMMENT_ONLY = new RegExp(
  String.raw`catch\s*(?:\(\s*\w+\s*\))?\s*\{(${COMMENTS_ONLY})\}`,
  "g",
);
const PROMISE_DISCARD = new RegExp(
  String.raw`\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*(?:\{${COMMENTS_ONLY}\}|undefined|null|false|void 0)\s*\)`,
  "g",
);
const CONSOLE_ERROR = /console\.error\(/g;

type Offender = { filePath: string; line: number; rule: string };

function gitLsFilesAll(): string[] {
  const stdout = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    encoding: "utf8",
  });
  return stdout
    .split("\n")
    .map((line) => line.trim().replaceAll("\\", "/"))
    .filter(Boolean);
}

function isInScope(filePath: string): boolean {
  return (
    filePath.startsWith("src/") &&
    filePath.endsWith(".ts") &&
    !filePath.endsWith(".test.ts") &&
    !filePath.endsWith(".e2e-harness.ts") &&
    !BUNDLES.has(filePath)
  );
}

function lineOf(content: string, index: number): number {
  return content.slice(0, index).split("\n").length;
}

function hasReasonNear(lines: string[], line: number): boolean {
  return lines[line - 1].includes(REASON_MARKER) || (lines[line - 2] ?? "").includes(REASON_MARKER);
}

function scan(filePath: string, content: string): Offender[] {
  const lines = content.split("\n");
  const offenders: Offender[] = [];

  for (const match of content.matchAll(CATCH_COMMENT_ONLY)) {
    const comments = match[1].trim();
    if (
      !comments.startsWith(`// ${REASON_MARKER}`) &&
      !comments.startsWith(`/* ${REASON_MARKER}`)
    ) {
      const rule = comments ? "catch-comment-only" : "catch-empty";
      offenders.push({ filePath, line: lineOf(content, match.index), rule });
    }
  }
  for (const match of content.matchAll(PROMISE_DISCARD)) {
    const line = lineOf(content, match.index);
    if (!match[0].includes(REASON_MARKER) && !hasReasonNear(lines, line)) {
      offenders.push({ filePath, line, rule: "promise-discard" });
    }
  }
  for (const match of content.matchAll(CONSOLE_ERROR)) {
    const line = lineOf(content, match.index);
    if (!hasReasonNear(lines, line)) {
      offenders.push({ filePath, line, rule: "console-error" });
    }
  }
  return offenders;
}

async function main() {
  // Makes `... | head` safe.
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") {
      process.exit(0);
    }
    throw error;
  });

  const files = gitLsFilesAll().filter((filePath) => isInScope(filePath) && existsSync(filePath));
  const results = await Promise.all(
    files.map(async (filePath) => scan(filePath, await readFile(filePath, "utf8"))),
  );
  const offenders = results.flat();
  if (!offenders.length) {
    return;
  }

  for (const offender of offenders) {
    // eslint-disable-next-line no-console
    console.log(`${offender.filePath}:${offender.line}\t${offender.rule}`);
  }
  process.exitCode = 1;
}

await main();
