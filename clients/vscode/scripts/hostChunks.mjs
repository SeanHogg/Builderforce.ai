/**
 * esbuild splits shared modules in ESM format. Emit each result as CommonJS for VS Code's
 * require("vscode") hook, native addon loading and existing __dirname-relative assets.
 * Every chunk stays beside extension.js. Node's module cache supplies one instance to
 * activation, commands, and subsequent lazy imports.
 */
import * as esbuild from "esbuild";
import { readdirSync } from "node:fs";
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const HOST_ENTRY = "extension.js";
const STARTUP_MANIFEST = "host-startup.json";

/** The package's runtime bundle guards also apply to lazy host chunks. */
export function hostChunkFiles(outdir) {
  return readdirSync(outdir)
    .filter(name => name === HOST_ENTRY || /^host-.*\.js$/.test(name))
    .map(name => path.join(outdir, name));
}

/**
 * Static dependencies in require order. Loading a member of a cycle first can change its
 * partially initialized exports. Enter each cycle through the same module the host would
 * have entered originally and let Node resolve the entire branch in its normal order.
 * @param {import('esbuild').Metafile['outputs']} outputs
 * @param {string} entry
 */
export function activationChunks(outputs, entry) {
  const loaded = new Set();
  const visiting = new Set();
  const cycles = new Set();
  const order = [];
  function visit(file) {
    if (visiting.has(file)) { cycles.add(file); return; }
    if (loaded.has(file)) return;
    visiting.add(file);
    const start = order.length;
    for (const dependency of outputs[file].imports) {
      if (!dependency.external && dependency.kind === "import-statement") visit(dependency.path);
    }
    if (cycles.has(file)) order.length = start;
    visiting.delete(file);
    loaded.add(file);
    order.push(path.basename(file));
  }
  visit(entry);
  return order;
}

/** JavaScript bytes loaded through host startup, before the runtime's activate() runs.
 * @param {string} outdir
 * @returns {Promise<{ files: string[], bytes: number }>}
 */
export async function startupBytes(outdir) {
  const order = JSON.parse(await readFile(path.join(outdir, STARTUP_MANIFEST), "utf8"));
  if (!Array.isArray(order) || !order.length || !order.every(name => typeof name === "string" && /^[\w-]+\.js$/.test(name))) {
    throw new Error("Expected a non-empty array of JavaScript basenames in " + STARTUP_MANIFEST);
  }
  const files = [...new Set([HOST_ENTRY, ...order])];
  const stats = await Promise.all(files.map(name => lstat(path.join(outdir, name))));
  if (stats.some(stat => !stat.isFile())) throw new Error("Expected regular files in the startup set");
  return { files, bytes: stats.reduce((sum, stat) => sum + stat.size, 0) };
}

/** esbuild emits a literal relative import for each split point. These generated modules
 * have CommonJS export objects after the final transform. Load them through require so
 * their default exports and namespace identity survive. Runtime URL imports (the
 * launcher loads ESM assets this way) must still go through Node's native import().
 * @param {string} source
 * @param {import('esbuild').Metafile['outputs'][string]} output
 */
export function useChunkRequires(source, output) {
  const internal = new Set(output.imports.filter(edge => !edge.external && edge.kind === "dynamic-import")
    .map(edge => "./" + path.basename(edge.path)));
  return source.replace(/\bimport\((["'])(\.\/host-[\w-]+\.js)\1\)/g, (call, _quote, specifier) =>
    internal.has(specifier) ? `Promise.resolve().then(() => require(${JSON.stringify(specifier)}))` : call);
}

/** @param {import('esbuild').BuildOptions & { outfile: string }} base
 * @returns {import('esbuild').BuildOptions} */
export function hostChunkOptions(base) {
  const { outfile, sourcemap, ...shared } = base;
  const outdir = path.dirname(outfile);
  return {
    ...shared, format: "esm", outdir, splitting: true, metafile: true, write: false,
    // Make the registration groups separate entry points in the SAME link operation. No
    // group duplicates a shared dependency; a dynamic-only import stays outside startup.
    entryPoints: {
      extension: "src/activation/hostEntry.ts",
      "host-runtime": "src/extension.ts",
      "host-brain": "src/brain/brainRunHostPorts.ts",
      "host-store": "src/localFirst/localFirstStore.ts",
      "host-knowledge": "src/knowledge/knowledgeCommands.ts",
      "host-composer": "src/composerCommands/host.ts",
      "host-models": "src/models/localLevers.ts",
      "host-workspace": "src/workspace/workspaceSurface.ts",
      "host-agents": "src/agents/localAgentRunPorts.ts",
    },
    chunkNames: "host-chunk-[hash]",
    sourcemap: sourcemap ? "inline" : false,
    plugins: [...(base.plugins ?? []), {
      name: "host-commonjs-chunks",
      setup(build) {
        build.onEnd(async result => {
          if (result.errors.length) return;
          const outputs = result.metafile.outputs;
          const entry = Object.keys(outputs).find(file => outputs[file].entryPoint === "src/extension.ts");
          if (!entry) throw new Error("Missing extension activation entry in host bundle");
          await mkdir(outdir, { recursive: true });
          await Promise.all(result.outputFiles.map(async file => {
            const key = path.relative(build.initialOptions.absWorkingDir ?? process.cwd(), file.path).split(path.sep).join("/");
            const transformed = await esbuild.transform(useChunkRequires(file.text, outputs[key]), {
              format: "cjs", platform: "node", target: base.target, minify: base.minify,
              sourcefile: file.path, sourcemap: sourcemap ? "external" : false,
            });
            if (sourcemap) await writeFile(file.path + ".map", transformed.map);
            const map = sourcemap ? "\n//# sourceMappingURL=" + path.basename(file.path) + ".map\n" : "";
            await writeFile(file.path, transformed.code + map);
          }));
          // Publish the load order last so a manifest never points at an unwritten chunk.
          await writeFile(path.join(outdir, STARTUP_MANIFEST), JSON.stringify(activationChunks(outputs, entry)));
        });
      },
    }],
  };
}
