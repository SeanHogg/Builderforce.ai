/**
 * Where the `bfi` command-line engine is on this machine. The ONE resolver, in order:
 *
 *  1. `<appRoot>/bfi/bfi[.exe]` — the copy Synapse's installer ships beside the app (a
 *     contract with the builderforce-inference release work: that is where it puts it);
 *  2. `bfi` on PATH (the shared shell-style lookup, `agents/binaryOnPath.ts`);
 *  3. `~/.cargo/bin/bfi[.exe]` — a `cargo install` that never made it onto PATH.
 *
 * Undefined when none is there. `vscode`-free (every input is injected) so the order is
 * unit tested.
 */
import * as path from "node:path";
import { findOnPath, type PathLookup } from "../agents/binaryOnPath";

export interface BfiBinaryLookup extends PathLookup {
  /** The app's install root (`vscode.env.appRoot`). */
  appRoot: string;
  /** The user's home directory. */
  homedir: string;
}

/** The file name of the engine on `platform`. */
export function bfiFileName(platform: NodeJS.Platform): string {
  return platform === "win32" ? "bfi.exe" : "bfi";
}

/** The models the Desktop installer ships, beside its engine (builderforce-inference `app/scripts/lib.mjs`, `MODELS_DIR`). */
export function bundledModelDir(appRoot: string, platform: NodeJS.Platform): string {
  return (platform === "win32" ? path.win32 : path.posix).join(appRoot, "bfi", "models");
}

/** The candidates tried before and after PATH, in order. */
export function bundledAndCargoCandidates(lookup: Pick<BfiBinaryLookup, "appRoot" | "homedir" | "platform">): {
  bundled: string;
  cargo: string;
} {
  const flavour = lookup.platform === "win32" ? path.win32 : path.posix;
  const file = bfiFileName(lookup.platform);
  return {
    bundled: flavour.join(lookup.appRoot, "bfi", file),
    cargo: flavour.join(lookup.homedir, ".cargo", "bin", file),
  };
}

/** The path of a usable `bfi`, or undefined when this machine has none. */
export async function resolveBfiBinary(lookup: BfiBinaryLookup): Promise<string | undefined> {
  const { bundled, cargo } = bundledAndCargoCandidates(lookup);
  if (lookup.appRoot && (await lookup.isFile(bundled))) return bundled;
  const onPath = await findOnPath("bfi", lookup);
  if (onPath) return onPath;
  if (lookup.homedir && (await lookup.isFile(cargo))) return cargo;
  return undefined;
}
