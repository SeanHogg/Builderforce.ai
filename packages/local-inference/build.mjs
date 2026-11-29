import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const manifest = JSON.parse(await readFile(new URL("./package.json", import.meta.url), "utf8"));

// Source-only siblings (`@builderforce/model-catalog`) are resolved through tsconfig `paths` and
// bundled in; only declared runtime dependencies stay external.
await build({
  entryPoints: Object.values(manifest.exports),
  bundle: true,
  format: "esm",
  target: "es2022",
  outdir: "dist",
  external: Object.keys(manifest.dependencies ?? {}),
});
