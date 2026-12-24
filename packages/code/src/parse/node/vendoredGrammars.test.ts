import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { grammarSourceOf, TREE_SITTER_GRAMMAR_SOURCES, TREE_SITTER_GRAMMAR_WASMS } from "../grammars.js";
import { parseSource } from "./node-tree-sitter.js";
import { installedTreeSitterFiles } from "./treeSitterFiles.js";

const CODE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

interface VendorRecord { grammar: string; version: string; source: string; release: string; bytes: number; sha256: string }

describe("vendored grammars and the grammar source map", () => {
  it("each vendored wasm is the upstream release asset its source-map row pins (owner, tag, sha256, size), and SOURCE.json agrees", () => {
    const vendored = Object.entries(TREE_SITTER_GRAMMAR_SOURCES).flatMap(([wasm, s]) => (s.package === null ? [{ wasm, row: s }] : []));
    expect(vendored.map((v) => v.wasm)).toEqual(["tree-sitter-rust.wasm", "tree-sitter-swift.wasm"]);
    for (const { wasm, row } of vendored) {
      const dir = path.join(CODE_ROOT, row.dir);
      const bytes = readFileSync(path.join(dir, wasm));
      // The committed file against the row's constants: the pin lives in the data, not beside the file it pins.
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(row.sha256);
      expect(bytes.length).toBe(row.bytes);
      const grammar = wasm.replace(/\.wasm$/, "");
      const record = JSON.parse(readFileSync(path.join(dir, "SOURCE.json"), "utf8")) as VendorRecord;
      expect({ grammar: record.grammar, version: record.version, sha256: record.sha256, bytes: record.bytes })
        .toEqual({ grammar, version: row.version, sha256: row.sha256, bytes: row.bytes });
      const source = new URL(record.source);
      expect(source.host).toBe("github.com");
      const [owner, repo, releases, download, tag, asset, ...rest] = source.pathname.split("/").filter(Boolean);
      expect({ owner, repo, releases, download, tag, asset, rest })
        .toEqual({ owner: row.owner, repo: grammar, releases: "releases", download: "download", tag: row.tag, asset: wasm, rest: [] });
      expect(record.release).toBe(`https://github.com/${row.owner}/${grammar}/releases/tag/${row.tag}`);
      expect(existsSync(path.join(dir, "LICENSE"))).toBe(true);
    }
  });

  it("installedTreeSitterFiles locates the runtime and every grammar the table lists, each where its source says", () => {
    const files = installedTreeSitterFiles(CODE_ROOT);
    expect(existsSync(files.runtime)).toBe(true);
    for (const wasm of TREE_SITTER_GRAMMAR_WASMS) {
      const file = files.grammar(wasm);
      expect(existsSync(file)).toBe(true);
      expect(file.split(path.sep).join("/")).toContain(`${grammarSourceOf(wasm).dir}/${wasm}`);
    }
  });

  it("regression: `#` constructs parse clean on every parse, not only the first after load (the @repomix 0.7.1 Swift build failed them from the second parse on)", async () => {
    // A, B, A: the third parse is the one 0.7.1 failed, `#expect` after another file had been parsed.
    const withExpect = "import Testing\n\nfunc checks() {\n    #expect(1 == 1)\n}\n";
    const plain = "func total(rows: [Int]) -> Int {\n    var sum = 0\n    for row in rows {\n        sum += row\n    }\n    return sum\n}\n";
    const errors = [];
    for (const [file, text] of [["Sources/A.swift", withExpect], ["Sources/B.swift", plain], ["Sources/A.swift", withExpect]] as const) {
      errors.push(await parseSource(file, text, (root) => root.hasError));
    }
    expect(errors).toEqual([false, false, false]);
  });

  it("regression: a repack.rs multi-line inner attribute parses clean (the 0.1.13 Rust grammar read it as a shebang plus an ERROR)", async () => {
    const source = '#![cfg_attr(\n    feature = "nightly",\n    feature(portable_simd)\n)]\n\nfn main() {\n    let x = 1;\n    println!("{}", x);\n}\n';
    expect(await parseSource("src/repack.rs", source, (root) => root.hasError)).toBe(false);
  });

  it("regression: a variable named raw borrowed as `&raw` parses clean (the 0.24.0 Rust grammar read it as `&raw const`)", async () => {
    const source = "pub fn read() -> Option<Discovery> {\n    let raw = std::fs::read_to_string(path()).ok()?;\n    serde_json::from_str(&raw).ok()\n}\n";
    expect(await parseSource("src/discovery.rs", source, (root) => root.hasError)).toBe(false);
  });
});
