/**
 * testModules.ts - the files a Rust `#[cfg(test)] mod name;` declaration points at. A module declared in a `mod.rs`, `lib.rs` or
 * `main.rs` lives beside it (`D/name.rs` or `D/name/mod.rs`); one declared in any other `D/foo.rs` lives under `D/foo/`
 * (`D/foo/name.rs` or `D/foo/name/mod.rs`). Grouping reads every such file as a test file. Pure.
 */

import type { FileFingerprint } from "./types.js";

/** A module root file: its child modules sit in its own directory. */
const MODULE_ROOT = /^(?:mod|lib|main)\.rs$/;

/** `/`-separated, so a path written with `\` resolves the same. */
export const slashPath = (path: string): string => path.replace(/\\/g, "/");

/** The candidate file paths of each test module `file` declares (`testModules`), `/`-separated. */
export function testModulePaths(file: Pick<FileFingerprint, "path" | "testModules">): string[] {
  if (!file.testModules?.length) return [];
  const path = slashPath(file.path);
  const cut = path.lastIndexOf("/");
  const dir = cut < 0 ? "" : path.slice(0, cut + 1);
  const base = path.slice(cut + 1);
  const parent = MODULE_ROOT.test(base) ? dir : `${dir}${base.replace(/\.rs$/, "")}/`;
  return file.testModules.flatMap((name) => [`${parent}${name}.rs`, `${parent}${name}/mod.rs`]);
}

/** Every file path the fingerprints' test-module declarations resolve to. */
export function testModuleFiles(files: readonly Pick<FileFingerprint, "path" | "testModules">[]): Set<string> {
  return new Set(files.flatMap(testModulePaths));
}
