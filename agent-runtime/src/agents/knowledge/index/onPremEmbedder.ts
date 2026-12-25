/**
 * On-prem's embedder for the knowledge index and the workspace code index: the ONE declared
 * chain (`EMBEDDER_CHAIN`, `@seanhogg/builderforce-memory/knowledge`), Bonsai 4B on `bfi`, over
 * the shared host (`@builderforce/agent-tools/knowledge-index` `hostEmbedder`,
 * `@builderforce/agent-tools/node-bfi-host`): the SAME addon resolver, model file store and
 * embedding host the editor uses.
 *
 * It is wired by default. The build ships the native addons beside the bundle
 * (`dist/bfi-node/`, `scripts/copy-bfi-node-addons.ts`); a source checkout reads the vendored
 * `packages/bfi-node`. The first request configures the host (the addon loads then, never at
 * startup), and when the model file is not cached it is downloaded once in the background to
 * the machine store `~/.builderforce/models` (`BFI_MODELS_DIR`, shared with the editor and
 * `bfi`; a file in the old `~/.builderforce/models/bfi` is moved there once; override
 * `BUILDERFORCE_BFI_MODEL_DIR`; opt out with
 * `BUILDERFORCE_EMBED_MODEL_DOWNLOAD=0`). Until it lands, and on a machine with no addon, the
 * indexes serve exact + lexical and the reason is logged once (`hostEmbedder`'s report sink),
 * never skipped silently.
 */

import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { EmbedderPort } from "@seanhogg/builderforce-memory/knowledge";
import {
  KNOWLEDGE_IDLE_MS,
  configureHostEmbedder,
  debouncedIdle,
  defaultEmbedderLink,
  hostEmbedder,
  hostEmbedderConfigured,
  type BfiTextEmbedder,
  type IdleScheduler,
} from "@builderforce/agent-tools/knowledge-index.js";
import {
  createEmbeddingHost,
  createFileModelStore,
  createHubLfsLookup,
  loadNativeBfi,
  migrateModelStore,
  nativeAddonPath,
  type BfiEmbedderFactoryOptions,
  type BfiNodeFace,
  withModelFileOverride,
  type FileModelStore,
} from "@builderforce/agent-tools/node-bfi-host";
import { defaultModelStoreDir, formatLocalModelRef } from "@seanhogg/builderforce-local-inference";
import { resolveBuilderForceAgentsPackageRootSync } from "../../../infra/builderforce-root.js";
import { createSubsystemLogger } from "../../../logging/subsystem.js";
import { BFI_NODE_DIST_DIR } from "../../bfi-node-dist.js";

const log = createSubsystemLogger("knowledge-index");

/** The native engine module, as far as this file needs to know. */
type NativeBfi = { BfiEngine: unknown };
type DisposableEmbedder = BfiTextEmbedder & { dispose(): void };

export interface OnPremEmbedderDeps {
  /** The `@seanhogg/bfi-node` loader face, or undefined when none is installed. */
  face?: () => BfiNodeFace<NativeBfi> | undefined;
  /** The directories the addon may be in, first match wins. */
  addonDirs?: () => string[];
  /** Where the model file lives. */
  modelDir?: string;
  store?: FileModelStore;
  /** A user-supplied GGUF the host loads in place of the catalog's model file (`memorySearch.local.modelPath`). */
  modelFile?: string;
  /** Loads brain-embedded's `createBfiEmbedder`. */
  importBfi?: () => Promise<{ createBfiEmbedder(options: BfiEmbedderFactoryOptions<NativeBfi>): DisposableEmbedder }>;
  /** Download the model when it is not cached (default on; `BUILDERFORCE_EMBED_MODEL_DOWNLOAD=0` turns it off). */
  download?: boolean;
  report?: (error: unknown) => void;
  /** The scheduler the model load waits for; injected by tests. */
  idle?: IdleScheduler;
}

/** Where the addons are: the build's `dist/bfi-node`, else the monorepo's vendored package. */
function defaultAddonDirs(): string[] {
  const root = resolveBuilderForceAgentsPackageRootSync({
    moduleUrl: import.meta.url,
    argv1: process.argv[1],
    cwd: process.cwd(),
  });
  return root ? [path.join(root, "dist", BFI_NODE_DIST_DIR), path.join(root, "..", "packages", "bfi-node")] : [];
}

function defaultFace(dirs: string[]): BfiNodeFace<NativeBfi> | undefined {
  const loader = dirs.map((dir) => path.join(dir, "index.js")).find((file) => existsSync(file));
  return loader ? (createRequire(import.meta.url)(loader) as BfiNodeFace<NativeBfi>) : undefined;
}

/** Where this runtime kept the embedding model before the shared store (OWN-G006). */
function legacyModelDir(): string {
  return path.join(os.homedir(), ".builderforce", "models", "bfi");
}

/**
 * The ONE machine store (`defaultModelStoreDir`: `BFI_MODELS_DIR`, else
 * `~/.builderforce/models`), shared with the editor and `bfi ls` / `bfi serve`.
 * `BUILDERFORCE_BFI_MODEL_DIR` still overrides it for this runtime alone.
 */
export function onPremModelStoreDir(): string {
  return process.env.BUILDERFORCE_BFI_MODEL_DIR?.trim() || defaultModelStoreDir(process.env, os.homedir());
}

/**
 * The embedder over brain-embedded's adapter, which is imported on first use (it is a runtime
 * dependency, not loaded at startup): a missing package fails the model load, which is reported.
 */
function lazyEmbedder(
  options: BfiEmbedderFactoryOptions<NativeBfi>,
  importBfi: NonNullable<OnPremEmbedderDeps["importBfi"]>,
): DisposableEmbedder {
  let inner: Promise<DisposableEmbedder> | undefined;
  const get = (): Promise<DisposableEmbedder> => (inner ??= importBfi().then((m) => m.createBfiEmbedder(options)));
  return {
    embed: async (texts, signal) => (await get()).embed(texts, signal),
    dispose() {
      const dying = inner;
      inner = undefined;
      void dying?.then((e) => e.dispose(), () => undefined);
    },
  };
}

/**
 * The Bfi embedder entry, loaded at run time only. Its types are not needed — the `importBfi` contract above is the
 * seam — so the specifier is a value: tsc never resolves it, and agent-runtime type-checks without brain-embedded's
 * built dist (which is build output, not tracked). `onPremEmbedder.test.ts` pins it to a real export of that package.
 */
export const BFI_EMBEDDER_MODULE = "@seanhogg/builderforce-brain-embedded/bfi";

let installedModelFile: string | undefined;

/** Configures the host embedder for this process. Idempotent per call: the last one wins. */
export function installOnPremEmbedder(deps: OnPremEmbedderDeps = {}): void {
  installedModelFile = deps.modelFile;
  const report = deps.report ?? ((e: unknown) => log.warn(`embedder: ${e instanceof Error ? e.message : String(e)}`));
  const dirs = deps.addonDirs ?? defaultAddonDirs;
  const modelDir = deps.modelDir ?? onPremModelStoreDir();
  // A catalog GGUF is verified against the hub API's LFS sha256; a failed lookup is reported and falls back.
  const baseStore = deps.store ?? createFileModelStore(modelDir, undefined, { hubDigests: createHubLfsLookup((input, init) => fetch(input, init), report) });
  // Once per process, into the shared store only: the model this runtime downloaded to its old
  // private folder moves over instead of being fetched again (each failure is reported).
  const migrated: Promise<unknown> | undefined =
    !deps.modelDir && !deps.store && !process.env.BUILDERFORCE_BFI_MODEL_DIR?.trim()
      ? migrateModelStore(legacyModelDir(), modelDir, report)
      : undefined;
  const store = deps.modelFile ? withModelFileOverride(baseStore, deps.modelFile) : baseStore;
  const importBfi = deps.importBfi ?? (() => import(BFI_EMBEDDER_MODULE) as ReturnType<NonNullable<OnPremEmbedderDeps["importBfi"]>>);

  let native: NativeBfi | null | undefined;
  const nativeModule = (): NativeBfi | null => {
    if (native !== undefined) return native;
    const where = dirs();
    const face = (deps.face ?? (() => defaultFace(where)))();
    const addon = face ? nativeAddonPath(where, face.addonFileName) : undefined;
    native = face ? loadNativeBfi(face, addon, report) : null;
    return native;
  };

  const host = createEmbeddingHost<NativeBfi, DisposableEmbedder>({
    native: nativeModule,
    store,
    modelDir,
    ...(deps.modelFile ? { modelFile: deps.modelFile } : {}),
    createEmbedder: (options) => lazyEmbedder(options, importBfi),
  });

  // One download attempt per process, started the first time a request finds the engine but
  // no model file. A failure is reported and not retried until the next process.
  const ref = formatLocalModelRef("bfi", defaultEmbedderLink().model);
  // A user-supplied file is never downloaded over.
  const mayDownload = !deps.modelFile && (deps.download ?? process.env.BUILDERFORCE_EMBED_MODEL_DOWNLOAD !== "0");
  let attempted = false;
  const startDownload = (): void => {
    if (attempted || !mayDownload) return;
    attempted = true;
    log.info(`embedder: downloading the embedding model (${ref}) to ${modelDir}`);
    (migrated ? migrated.then(() => store.download(ref)) : store.download(ref)).then(
      () => log.info("embedder: the embedding model is cached"),
      (e: unknown) => report(new Error(`embedder_model_download_failed: ${e instanceof Error ? e.message : String(e)}`)),
    );
  };

  configureHostEmbedder({
    engine: () => host.embedder(),
    stamp: () => {
      const stamp = host.stamp();
      if (!stamp && host.embedder()) startDownload();
      return stamp;
    },
    revision: () => host.revision(),
    report,
    idle: deps.idle ?? debouncedIdle(KNOWLEDGE_IDLE_MS, (e) => log.debug(`embedder idle pass failed: ${String(e)}`)),
  });
}

/** The warm embedder right now; undefined ⇒ exact + lexical only. */
export function onPremEmbedder(modelFile?: string): Promise<EmbedderPort | undefined> {
  // A user-supplied GGUF (memory `provider: "local"`) reconfigures the ONE host onto that file.
  if (modelFile && modelFile !== installedModelFile) {
    installOnPremEmbedder({ modelFile });
  } else if (!hostEmbedderConfigured()) {
    installOnPremEmbedder();
  }
  return hostEmbedder();
}
