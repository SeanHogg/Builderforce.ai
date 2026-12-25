import { readFileSync } from "node:fs";
import { join } from "node:path";
import JSON5 from "json5";

/** A bare package name: `name` or `@scope/name`, no subpath and no wildcard. */
const BARE_PACKAGE = /^(?:@[^/*]+\/)?[^/*@][^/*]*$/;

const DECLARATION = /\.d\.[cm]?ts$/;

/** The dependency fields whose packages tsdown keeps external (never bundled, so never path-resolved). */
const EXTERNAL_FIELDS = ["dependencies", "peerDependencies", "optionalDependencies"] as const;

/**
 * The bare packages whose tsconfig `paths` target is a declaration file and that the bundle inlines
 * (not a runtime dependency, which tsdown keeps external). tsc needs that `.d.ts` path; rolldown
 * applies tsconfig paths ahead of normal resolution and would parse the `.d.ts` as code, so each one
 * must bundle from its runtime entry instead (`packageEsmEntryResolve`). Read from tsconfig.json
 * itself, so a new `.d.ts` path is covered with no second list to keep in step.
 */
export function declarationPathPackages(packageRoot: string): string[] {
  const tsconfig = JSON5.parse(readFileSync(join(packageRoot, "tsconfig.json"), "utf8")) as {
    compilerOptions?: { paths?: Record<string, string[]> };
  };
  const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8")) as Partial<
    Record<(typeof EXTERNAL_FIELDS)[number], Record<string, string>>
  >;
  const external = new Set(EXTERNAL_FIELDS.flatMap((field) => Object.keys(manifest[field] ?? {})));
  return Object.entries(tsconfig.compilerOptions?.paths ?? {})
    .filter(([key, targets]) => BARE_PACKAGE.test(key) && !external.has(key) && DECLARATION.test(targets[0] ?? ""))
    .map(([key]) => key)
    .sort();
}
