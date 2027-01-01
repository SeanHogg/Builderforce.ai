/**
 * The Model Studio's local evaluator as the extension host constructs it (extension.ts, at
 * activation): `createLocalModelEvaluator`'s loop over the runtime's ONE tenant store and the
 * tenant's rows, with the native `BfiEngine` behind it.
 *
 * The addon is resolved the SAME way `runtime.ts` resolves it — this platform's tagged file in the
 * extension's `out/`, through `@seanhogg/bfi-node`'s own loader — and the loaded module is memoized
 * HERE, once: an evaluation creates an engine per run (`BfiEngine.create`) but never maps the addon
 * again, and a build or machine without one reports it as `engine_unavailable` rather than failing
 * the Studio (its webview then keeps the localized "not supported here" path).
 *
 * Free of `vscode`; the addon path, the loader and the clock are injectable, so the composition is
 * unit tested without a native engine.
 */
import * as os from "node:os";
import * as path from "node:path";
import nativeSource from "../../../../packages/bfi-node/SOURCE.json";
import { loadNativeBfi, nativeAddonPath, type FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import type { ArtifactManifest } from "@builderforce/model-artifact";
import type { StudioLocalEvaluator } from "@builderforce/model-studio/host/engines";
import { addonFileName, loadBfiNode } from "@seanhogg/bfi-node";
import type { EngineFitReport, LocalCatalogModel } from "@seanhogg/builderforce-local-inference";
import { createFitReportReader, type FitReportAsk } from "./fitReports";
import { createBfiEvalEngine, createLocalModelEvaluator, type BfiEngineLike, type LocalEvalStore } from "./localEvaluator";
import { nativeFailureLine } from "./nativeFailure";

/** The slice of the loaded `@seanhogg/bfi-node` module the evaluator creates engines from. */
export interface NativeBfiModule {
  BfiEngine: {
    create(): Promise<BfiEngineLike>;
    /** The engine's header-derived fit plan of one model file (`createFitReportReader`); an older addon has none. */
    fit?(file: string, options?: FitReportAsk): Promise<EngineFitReport>;
  };
}

export interface HostLocalEvaluatorDeps {
  /** The extension's install directory (`context.extensionPath`): the addon is detected in its `out/`. */
  extensionPath: string;
  /** The runtime's ONE tenant store (`HostBfiRuntime.store`). */
  store: LocalEvalStore;
  /** The tenant's catalog rows, read per call (`TenantModelRows.rows`). */
  rows(): readonly LocalCatalogModel[];
  /** An artifact's §2 manifest from the same listing (`TenantModelRows.manifestOf`). */
  manifestOf(artifactId: string): ArtifactManifest | undefined;
  /**
   * The file view of the same store (`FileModelStore.fileOf`/`adapterDirOf`), for the engine's
   * fit plans: the memory coexistence check of a base+candidate pair goes by the engine's own
   * plan of the downloaded files. Without it the check cannot be answered and a two-model
   * evaluation refuses `memory_unavailable`.
   */
  fitStore?: Pick<FileModelStore, "fileOf" | "adapterDirOf">;
  /**
   * The memory a mixture-of-experts model's experts load with (the runtime's `expertMemory`), so
   * the fit plan is asked with what the load will get; read per evaluation.
   */
  expertMemory?: () => string;
  /** Where a native failure is reported (default `console.error`). */
  report?: (line: string) => void;
  /** The native addon's path (`null` = none); default: detected in `out/`, as the runtime detects it. */
  nativePath?: string | null;
  /** Loads the addon (default: `@seanhogg/bfi-node`'s own loader); injected by tests. */
  loadNative?: (addonPath: string | undefined, onFailure?: (error: unknown) => void) => NativeBfiModule | null;
  /** Milliseconds; default `Date.now`. */
  now?: () => number;
}

export function createHostLocalEvaluator(deps: HostLocalEvaluatorDeps): StudioLocalEvaluator {
  const report = deps.report ?? ((line: string) => console.error(line));
  const addon = deps.nativePath === undefined
    ? nativeAddonPath(path.join(deps.extensionPath, "out"), addonFileName)
    : (deps.nativePath ?? undefined);
  const loadNative = deps.loadNative ?? ((file, onFailure) => loadNativeBfi<NativeBfiModule>({ loadBfiNode }, file, onFailure));
  // Mapped once, on the FIRST evaluation — never at activation (the panel may never evaluate), and
  // never again after: Node's own module cache makes a repeat cheap, but the refusal of a machine
  // without an addon must be read once and then answered from memory, like the runtime's `native`.
  let loaded: { module: NativeBfiModule | null } | undefined;
  const nativeModule = (): NativeBfiModule | null =>
    (loaded ??= { module: loadNative(addon, (error) => report(nativeFailureLine(error))) }).module;
  // The engine's fit plans of the downloaded files, resolved like the runtime's (`runtime.ts`
  // composes the same reader over the same engine and store): the memory check goes by the
  // load's own plan. No fitStore means no answer and a two-model evaluation refuses.
  const fitReader = deps.fitStore
    ? createFitReportReader({ store: deps.fitStore, engine: () => nativeModule()?.BfiEngine, report })
    : undefined;

  return createLocalModelEvaluator({
    store: deps.store,
    rows: deps.rows,
    manifestOf: deps.manifestOf,
    engine: async () => {
      const module = nativeModule();
      if (!module) return null;
      return createBfiEvalEngine(await module.BfiEngine.create());
    },
    fitReports: async () =>
      fitReader ? fitReader(deps.rows(), undefined, undefined, deps.expertMemory?.()) : {},
    // The build the record's `engineVersion` names: the vendored addon's own version stamp.
    engineVersion: () => nativeSource.version,
    hardware: async () => ({ deviceMemoryBytes: os.totalmem() }),
    ...(deps.now ? { now: deps.now } : {}),
    report,
  });
}
