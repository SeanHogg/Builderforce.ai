/**
 * The page plugins `/launch` hands `createLocalLauncher` (`host.ts`): today one, `agents` — the workforce and its Agent
 * World (`plugin.ts`). Its module is the browser bundle esbuild writes to `out/bfwc/plugins/agents.js`; its stylesheet
 * is agent-world's `WORKFORCE_CONTROL_CSS` (served from the page's origin, as its CSP requires); its config is localized here, in
 * the extension host, at each launch.
 */
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import type { LauncherPluginSource } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { WORKFORCE_CONTROL_CSS } from "@builderforce/agent-world";
import { agentsPluginConfig } from "./agentsPluginConfig";

/** Where esbuild writes the bundle, under the launcher's `distDir`. */
export const AGENTS_PLUGIN_FILE = path.join("plugins", "agents.js");

/** Resolve only hash-named chunks from the shipped manifest, never request paths. */
function pluginChunks(directory: string) {
  const file = path.join(directory, "agents.json");
  const chunks = new Map<string, () => Promise<string>>();
  if (!existsSync(file)) return chunks; // Older single-file builds.
  const { chunks: names } = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(names)) throw new Error("Invalid agents module manifest");
  for (const name of names) {
    if (typeof name !== "string" || !/^agents-[A-Z0-9]{8}\.js$/.test(name)) throw new Error("Invalid agents module name");
    const source = path.join(directory, name);
    chunks.set(name, () => readFile(source, "utf8"));
  }
  return chunks;
}

/** The plugins for one launch. A missing bundle (a dev build that skipped it) launches without them, and says so. */
export function launcherPlugins(distDir: string, log: (line: string) => void, read: (file: string) => string = (file) => readFileSync(file, "utf8"), projectId?: string, approvalApplicationId?: string): LauncherPluginSource[] {
  let module: string;
  let chunks: LauncherPluginSource["chunks"];
  try {
    const file = path.join(distDir, AGENTS_PLUGIN_FILE);
    module = read(file);
    chunks = pluginChunks(path.dirname(file));
  } catch (error) {
    log(`[launch] the agents plugin is not in this build (${error instanceof Error ? error.message : String(error)}); launching without the Agent World.`);
    return [];
  }
  return [{ id: "agents", module, chunks, style: WORKFORCE_CONTROL_CSS, config: { ...agentsPluginConfig(projectId), ...(approvalApplicationId ? { approvalApplicationId } : {}) } }];
}
