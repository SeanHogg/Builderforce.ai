import { describe, expect, it } from "vitest";
import { duplicateSyntaxPort } from "../../parse/node/duplicateSyntax.js";
import { findDuplicateGroups } from "../group.js";
import type { FileFingerprint } from "../types.js";
import { syntaxFingerprint } from "./syntaxFingerprint.js";

const syntax = duplicateSyntaxPort();

async function fp(path: string, text: string): Promise<FileFingerprint> {
  const errors: unknown[] = [];
  const print = await syntaxFingerprint(path, text, `h:${path}`, syntax, (e) => errors.push(e));
  expect(errors.map(String)).toEqual([]);
  return print;
}

const hashOf = async (path: string, text: string, name = "run"): Promise<string> => {
  const unit = (await fp(path, text)).units.find((u) => u.name === name);
  expect(unit, `${path} has a measured ${name}`).toBeDefined();
  return unit!.hash;
};

/** `run` takes `p` and calls `c` six times: `c === p` is a bound callee (a parameter), anything else a free one. */
const SHAPES: ReadonlyArray<{ language: string; ext: string; src: (p: string, c: string) => string }> = [
  { language: "rust", ext: "rs", src: (p, c) => `pub fn run(${p}: fn(u32) -> u32, n: u32) -> u32 {\n    let mut t = 0;\n${`    t += ${c}(n + 1) * 2;\n`.repeat(6)}    t\n}\n` },
  { language: "python", ext: "py", src: (p, c) => `def run(${p}, n):\n    t = 0\n${`    t += ${c}(n + 1) * 2\n`.repeat(6)}    return t\n` },
  { language: "go", ext: "go", src: (p, c) => `package a\n\nfunc run(${p} func(int) int, n int) int {\n\tt := 0\n${`\tt += ${c}(n + 1) * 2\n`.repeat(6)}\treturn t\n}\n` },
  { language: "c", ext: "c", src: (p, c) => `int run(int (*${p})(int), int n) {\n    int t = 0;\n${`    t += ${c}(n + 1) * 2;\n`.repeat(6)}    return t;\n}\n` },
  { language: "cpp", ext: "cpp", src: (p, c) => `int run(int (*${p})(int), int n) {\n    int t = 0;\n${`    t += ${c}(n + 1) * 2;\n`.repeat(6)}    return t;\n}\n` },
  { language: "c_sharp", ext: "cs", src: (p, c) => `class K {\n    int run(Func<int, int> ${p}, int n) {\n        int t = 0;\n${`        t += ${c}(n + 1) * 2;\n`.repeat(6)}        return t;\n    }\n}\n` },
  { language: "kotlin", ext: "kt", src: (p, c) => `fun run(${p}: (Int) -> Int, n: Int): Int {\n    var t = 0\n${`    t += ${c}(n + 1) * 2\n`.repeat(6)}    return t\n}\n` },
  { language: "swift", ext: "swift", src: (p, c) => `func run(${p}: (Int) -> Int, n: Int) -> Int {\n    var t = 0\n${`    t += ${c}(n + 1) * 2\n`.repeat(6)}    return t\n}\n` },
];

describe.each(SHAPES)("tree-sitter callees: $language", ({ ext, src }) => {
  it("regression: a free callee is the operation, kept as written (two intrinsics never share a hash)", async () => {
    expect(await hashOf(`src/a.${ext}`, src("cb", "alpha_op"))).not.toBe(await hashOf(`src/b.${ext}`, src("cb", "beta_op")));
  });

  it("regression: a callee the unit binds itself (a parameter) stays a placeholder, so a renamed copy is still exact", async () => {
    expect(await hashOf(`src/a.${ext}`, src("cb", "cb"))).toBe(await hashOf(`src/b.${ext}`, src("hook", "hook")));
  });
});

const axpy = (name: string, [set1, load, fma, store]: readonly string[]): string => `pub unsafe fn ${name}(alpha: f32, xs: &[f32], ys: &mut [f32]) {
    let a = ${set1}(alpha);
    let n = xs.len() / 4 * 4;
    let mut i = 0;
    while i < n {
        let x = ${load}(xs.as_ptr().add(i));
        let y = ${load}(ys.as_ptr().add(i));
        let r = ${fma}(y, a, x);
        ${store}(ys.as_mut_ptr().add(i), r);
        i += 4;
    }
    for j in n..xs.len() {
        ys[j] += alpha * xs[j];
    }
}
`;

describe("tree-sitter callees: Rust", () => {
  it("regression: axpy_neon and axpy_avx2, differing only in their intrinsics, are no exact group", async () => {
    const neon = await fp("simd/neon/float.rs", axpy("axpy_neon", ["vdupq_n_f32", "vld1q_f32", "vfmaq_f32", "vst1q_f32"]));
    const avx = await fp("simd/x86/float.rs", axpy("axpy_avx2", ["_mm256_set1_ps", "_mm256_loadu_ps", "_mm256_fmadd_ps", "_mm256_storeu_ps"]));
    expect(neon.units[0]!.hash).not.toBe(avx.units[0]!.hash);
    expect(findDuplicateGroups([neon, avx]).filter((g) => g.match === "exact")).toEqual([]);
  });

  it("regression: the same intrinsics under another fn name are still an exact group", async () => {
    const ops = ["vdupq_n_f32", "vld1q_f32", "vfmaq_f32", "vst1q_f32"];
    const groups = findDuplicateGroups([await fp("src/a.rs", axpy("axpy_a", ops)), await fp("src/b.rs", axpy("axpy_b", ops))]);
    expect(groups.some((g) => g.match === "exact" && g.members.length === 2)).toBe(true);
  });

  it("regression: a local closure called by name stays a placeholder (renaming it keeps the hash)", async () => {
    const closure = (f: string): string =>
      `pub fn run(rows: &[u32]) -> u32 {\n    let ${f} = |x: u32| x * 2 + 1;\n    let mut t = 0;\n${`    t += ${f}(rows[0]) + ${f}(rows[1]);\n`.repeat(4)}    t\n}\n`;
    expect(await hashOf("src/a.rs", closure("f"))).toBe(await hashOf("src/b.rs", closure("scale")));
  });

  it("regression: a recursive call to the unit's own name stays a placeholder", async () => {
    const rec = (name: string): string =>
      `pub fn ${name}(n: u32) -> u32 {\n    if n < 2 { return n; }\n    let mut t = 0;\n${`    t += ${name}(n - 1) * 2;\n`.repeat(5)}    t\n}\n`;
    expect(await hashOf("src/a.rs", rec("fib"), "fib")).toBe(await hashOf("src/b.rs", rec("walk"), "walk"));
  });
});
