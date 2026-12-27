import { writeFile } from "node:fs/promises";
import path from "node:path";
import { activationChunks } from "./hostChunks.mjs";

/** Publish only this build's modules. Watch rebuilds can leave older hashes in the output folder. */
const manifest = {
  name: "launcher-agent-modules",
  setup(build) {
    build.onEnd(async ({ errors, metafile }) => {
      if (errors.length || !metafile) return;
      const outputs = metafile.outputs;
      const entry = Object.keys(outputs).find(file => path.basename(file) === "agents.js");
      if (!entry) throw new Error("Missing launcher agents entry");
      const chunks = Object.keys(outputs).filter(file => file !== entry && file.endsWith(".js")).map(file => path.basename(file));
      const startup = activationChunks(outputs, entry);
      await writeFile(path.join(path.dirname(entry), "agents.json"), JSON.stringify({ chunks, startup }));
    });
  },
};

/** @returns {import("esbuild").BuildOptions} */
export function launcherAgentsBuild(resolution, production = false) {
  return {
    ...resolution,
    entryPoints: ["src/composerCommands/launcherAgents/launcherEntry.ts"],
    bundle: true,
    outdir: path.join("out", "bfwc", "plugins"),
    entryNames: "agents",
    chunkNames: "agents-[hash]",
    splitting: true,
    metafile: true,
    plugins: [...resolution.plugins, manifest],
    platform: "browser",
    format: "esm",
    target: "es2022",
    sourcemap: !production,
    minify: true,
    treeShaking: true,
    legalComments: "none",
    logLevel: "warning",
  };
}
