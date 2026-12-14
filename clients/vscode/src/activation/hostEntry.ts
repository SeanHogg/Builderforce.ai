import { join } from "node:path";
import type { ExtensionContext } from "vscode";
import { createTimeBudgetedYield } from "@builderforce/agent-tools/time-budgeted-yield";
import type { BuilderforceApi } from "../api/builderforceApiTypes";

type Host = Pick<typeof import("../extension"), "activate" | "deactivate">;

/** The main module is last. Its synchronous imports have already entered Node's cache
 * in dependency order, with time left between groups for editor input and other extensions. */
export async function loadActivationHost(
  chunks: readonly string[],
  load: (file: string) => unknown,
  pause = createTimeBudgetedYield(),
): Promise<Host> {
  const entry = chunks.at(-1);
  if (!entry) throw new Error("BuilderForce activation manifest is empty");
  for (const dependency of chunks.slice(0, -1)) {
    load(dependency);
    await pause();
  }
  return load(entry) as Host;
}

let host: Host | undefined;

export async function activate(context: ExtensionContext): Promise<BuilderforceApi> {
  const load = (file: string): unknown => require(join(__dirname, file));
  const chunks = load("host-startup.json") as string[];
  host = await loadActivationHost(chunks, load);
  return host.activate(context);
}

export async function deactivate(): Promise<void> {
  await host?.deactivate();
}
