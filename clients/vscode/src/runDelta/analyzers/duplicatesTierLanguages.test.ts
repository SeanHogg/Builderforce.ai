import { describe, expect, it, vi } from "vitest";
import { ANALYZER_TOOLS } from "@builderforce/run-delta";
import type { RunContext } from "./sideContext";

vi.mock("../../host/hostLog", () => ({ hostLog: vi.fn() }));

const { duplicatesResults, manifestsOf } = await import("./duplicatesTier");

/** A Rust function well over the detector's minimum unit size, renameable. */
const rust = (name: string, list: string): string => `pub fn ${name}(${list}: &[u32], factor: u32) -> u32 {
    let mut total = 0;
    for row in ${list}.iter() {
        if *row > factor {
            total += row * factor;
        } else if *row == 0 {
            total -= 1;
        } else {
            total += 1;
        }
    }
    let average = if ${list}.is_empty() { 0 } else { total / ${list}.len() as u32 };
    average * 100 + factor * ${list}.len() as u32 - total
}
`;

function contextOf(texts: Record<string, string>): RunContext {
  return { universe: Object.keys(texts), ignored: [], textOf: async (_side: string, rel: string) => texts[rel] } as unknown as RunContext;
}

describe("the editor's duplicates measurement in other languages", () => {
  it("hands run-delta every ecosystem's manifest, not just package.json", () => {
    expect(manifestsOf(["package.json", "Cargo.toml", "crates/a/Cargo.toml", "svc/go.mod", "py/pyproject.toml", "App/App.csproj", "crates/a/src/lib.rs", "Cargo.lock"]))
      .toEqual(["package.json", "Cargo.toml", "crates/a/Cargo.toml", "svc/go.mod", "py/pyproject.toml", "App/App.csproj"]);
  });

  it("binds the tree-sitter port: a Rust change is measured in its crate, and the result names its languages", async () => {
    const ctx = contextOf({
      "Cargo.toml": "[workspace]\n", "crates/a/Cargo.toml": "[package]\n",
      "crates/a/src/one.rs": rust("sum_rows", "rows"), "crates/a/src/two.rs": rust("fold_items", "items"),
    });
    const { after } = await duplicatesResults(ctx, ["crates/a/src/two.rs"], new AbortController().signal);
    expect(after.status).toBe("ok");
    expect(after.tool).toBe(ANALYZER_TOOLS.duplicates);
    expect(after.languages).toEqual(expect.arrayContaining(["js", "rust"]));
    expect(after.findings.map((f) => f.identity.members)).toEqual([["crates/a/src/one.rs#sum_rows", "crates/a/src/two.rs#fold_items"]]);
  });
});
