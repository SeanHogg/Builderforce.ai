import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const manifest = JSON.parse(await readFile(new URL("./package.json", import.meta.url), "utf8"));

await build({
  entryPoints: Object.values(manifest.exports),
  bundle: true,
  splitting: true,
  format: "esm",
  target: "es2022",
  outdir: "dist",
  // Source-only packages resolve by alias: esbuild applies the nearest tsconfig `paths` per file, so a sibling
  // package's source (creation-canvas-contract/src/qa.ts) does not see this package's tsconfig paths.
  alias: {
    "@builderforce/code/hash": fileURLToPath(new URL("../code/src/hash/fnv.ts", import.meta.url)),
  },
  external: Object.keys(manifest.dependencies),
});
