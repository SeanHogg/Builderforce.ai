import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * scripts/pr enters `.worktrees/pr-N` of the git repository, which is the Builderforce.ai workspace root, not
 * agent-runtime. These pin the paths that have to name agent-runtime's own copy from that root: the root has one
 * pnpm workspace and one lockfile, but no build/check/test scripts, no vitest bin and no CHANGELOG.md.
 */
const read = (name: string) => readFileSync(new URL(`../scripts/${name}`, import.meta.url), "utf8");
const pr = read("pr");

describe("scripts/pr runs from the workspace root", () => {
  it("regression: re-execs the canonical agent-runtime/scripts/pr, which exists, not <root>/scripts/pr", () => {
    expect(pr).toContain('canonical_self="$canonical_repo_root/agent-runtime/scripts/$(basename "${BASH_SOURCE[0]}")"');
    expect(pr).not.toContain('canonical_self="$canonical_repo_root/scripts/');
  });

  it("regression: the repo_root fallback climbs from agent-runtime/scripts to the workspace root", () => {
    expect(pr).toContain('(cd "$script_dir/../.." && pwd)');
  });

  it("regression: looks for agent-runtime's vitest bin so the install does not rerun on every call", () => {
    expect(pr).toContain('[ ! -x "$RUNTIME_DIR/node_modules/.bin/vitest" ]');
    expect(pr).toContain('RUNTIME_DIR="agent-runtime"');
    expect(pr).toContain('pnpm install --frozen-lockfile --filter "{./agent-runtime/**}..."');
  });

  it("regression: build, check and test run as agent-runtime scripts, in the gates and the lease retry", () => {
    for (const script of ["build", "check", "test"]) {
      expect(pr.match(new RegExp(`pnpm --dir "\\$RUNTIME_DIR" ${script}\\b`, "g"))?.length).toBe(2);
      expect(pr).not.toMatch(new RegExp(`run_quiet_logged "[^"]*" "[^"]*" pnpm ${script}\\b`));
    }
  });

  it("regression: review-tests runs vitest inside agent-runtime", () => {
    expect(pr).toContain('pnpm --dir "$RUNTIME_DIR" vitest list "${runtime_targets[@]}"');
    expect(pr).toContain('pnpm --dir "$RUNTIME_DIR" vitest run "${runtime_targets[@]}"');
    expect(pr).not.toMatch(/ pnpm vitest (list|run) "\$@"/);
  });

  it("regression: the changelog the gates require is agent-runtime/CHANGELOG.md", () => {
    expect(pr).toContain('git diff --unified=0 origin/main...HEAD -- "$RUNTIME_DIR/CHANGELOG.md"');
    expect(pr).toContain('rg -q "^$RUNTIME_DIR/CHANGELOG\\\\.md\\$"');
  });

  it("regression: the docs-only filter recognises agent-runtime's README, CHANGELOG and docs config by root-relative path", () => {
    for (const name of ["README.*\\.md", "CHANGELOG\\.md", "mintlify\\.json", "docs\\.json"]) {
      expect(pr).toContain(`(agent-runtime/)?${name}$`);
    }
  });
});

/** The `runtime_relative_target` function body, cut from the script so the test runs the shipped code. */
function extractRuntimeRelativeTarget(script: string): string {
  const match = script.match(/^runtime_relative_target\(\) \{\n[\s\S]*?\n\}\n/m);
  if (!match) {
    throw new Error("runtime_relative_target() not found in scripts/pr");
  }
  return match[0];
}

const bashAvailable = spawnSync("bash", ["-c", "exit 0"], { encoding: "utf8" }).status === 0;

describe("scripts/pr runtime_relative_target", () => {
  const runTarget = (target: string): string => {
    // A Windows checkout may carry CRLF; bash would read the `\r` as part of each line.
    const fn = extractRuntimeRelativeTarget(pr.replace(/\r\n/g, "\n"));
    const program = `RUNTIME_DIR="agent-runtime"\n${fn}runtime_relative_target "$1"\n`;
    const result = spawnSync("bash", ["-c", program, "runtime_relative_target", target], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.replace(/\r?\n$/, "");
  };

  it.skipIf(!bashAvailable)(
    "regression: maps a root-relative and an agent-runtime-relative target to the same path",
    () => {
      expect(runTarget("agent-runtime/src/x.test.ts")).toBe("src/x.test.ts");
      expect(runTarget("src/x.test.ts")).toBe("src/x.test.ts");
    },
  );

  it.skipIf(!bashAvailable)("strips only a leading agent-runtime/ segment", () => {
    expect(runTarget("extensions/agent-runtime/x.test.ts")).toBe("extensions/agent-runtime/x.test.ts");
    expect(runTarget("agent-runtime-extra/x.test.ts")).toBe("agent-runtime-extra/x.test.ts");
  });
});

describe("scripts/pr-{review,prepare,merge} wrappers", () => {
  it.each(["pr-review", "pr-prepare", "pr-merge"])(
    "regression: %s hands off to the canonical agent-runtime/scripts/pr",
    (name) => {
      const wrapper = read(name);
      expect(wrapper).toContain('canonical_base="$(dirname "$common_git_dir")/agent-runtime/scripts/pr"');
      expect(wrapper).not.toContain('canonical_base="$(dirname "$common_git_dir")/scripts/pr"');
    },
  );
});
