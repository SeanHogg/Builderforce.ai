/**
 * The engine's header-derived fit plan (`BfiEngine.fit`) of the downloaded models, for the fit
 * (`LocalCpuSupport.fitReports`): read from each model's file, once per state of the file
 * (`suppliedFileStamp`), with the K/V type and expert memory the load will use — so a tenant
 * row's memory decision is the load's own plan, not the row's pre-download estimate. An adapter
 * row's plan is read from its BASE's file — what `fileOf` answers for it, as the load opens it —
 * with the adapter's OWN folder (`adapterDirOf`, as the load merges it); with no base file or no
 * adapter folder on disk there is no exact plan, and the row keeps the estimate. Answers live as
 * long as the reader, in memory only, so none outlives the addon that gave it. A plan is a pure
 * function of the file's state and the ask (the engine plans against a fixed machine, not the
 * moment's free memory), so the stamp and ask key are the whole cache key.
 *
 * Node only (fs, through the stamp).
 */
import { suppliedFileStamp, type FileModelStore, type TenantCatalogSnapshot } from "@builderforce/agent-tools/node-bfi-host";
import {
  EXPERT_KV_DTYPE,
  isTenantAdapterRow,
  modelHasExperts,
  type EngineFitReport,
  type ExpertSizes,
  type LocalCatalogModel,
  type LocalDeviceSupport,
} from "@seanhogg/builderforce-local-inference";
import { messageOf } from "../shared/messageOf";

/** What a fit report is asked with: the options the load will get (`BfiEngine.fit`). */
export interface FitReportAsk {
  /** For a model with experts only, as the load asks it ({@link EXPERT_KV_DTYPE}); a dense model's load takes the engine's default. */
  kvDtype?: typeof EXPERT_KV_DTYPE;
  /** The memory the person gives a model's experts, as the running worker loads with. */
  expertMemory?: string | number;
  /** An adapter row: its folder (`adapter_config.json`, `adapter_model.safetensors`) and declared base family. */
  loraAdapter?: { dir: string; architecture?: string };
}

export interface FitReportReaderDeps {
  store: Pick<FileModelStore, "fileOf" | "adapterDirOf">;
  /** The native engine, which reads one model file. None, or one from before `fit` (an older
   *  addon), answers no reports and every row keeps the estimate. Called per listing, so asking
   *  for a reader does not load the addon. */
  engine: () => { fit?(file: string, options?: FitReportAsk): Promise<EngineFitReport> } | undefined;
  report?: (line: string) => void;
}

/** The fit plan of those of `rows` that are downloaded, by ref. Every downloaded one is asked (an
 *  adapter row by its base's file). `sizes` (the expert sizes of the same listing) decides the
 *  K/V type the load will use; `expertMemory` is what the worker loads with. Never rejects: a
 *  model it cannot read is left out, and keeps the estimate. */
export type FitReportReader = (
  rows: readonly LocalCatalogModel[],
  snapshot?: TenantCatalogSnapshot,
  sizes?: Readonly<Record<string, ExpertSizes>>,
  expertMemory?: string | number,
) => Promise<Record<string, EngineFitReport>>;

export function createFitReportReader({ store, engine, report = (line: string) => console.error(line) }: FitReportReaderDeps): FitReportReader {
  /** One file's plans, one per ask (a base row and an adapter over it are two asks of the same
   *  file): keyed by the ask, held for one state of the file (`suppliedFileStamp`). */
  const known = new Map<string, { stamp: string; plans: Map<string, Promise<EngineFitReport | null>> }>();
  /** What was reported last of each model, so a refresh does not repeat it. */
  const told = new Map<string, string>();

  const planIn = (file: string, ask: FitReportAsk): Promise<EngineFitReport | null> => {
    const stamp = suppliedFileStamp(file);
    if (stamp === undefined) return Promise.resolve(null);
    let held = known.get(file);
    if (held?.stamp !== stamp) held = undefined;
    const askKey = JSON.stringify(ask);
    const cached = held?.plans.get(askKey);
    if (cached) return cached;
    const fit = engine()?.fit;
    if (!fit) return Promise.resolve(null);
    const fresh = held ?? { stamp, plans: new Map() };
    known.set(file, fresh);
    const plan = fit(file, ask);
    fresh.plans.set(askKey, plan);
    // A failed read is not kept: the next listing asks again.
    plan.catch(() => {
      if (fresh.plans.get(askKey) === plan) fresh.plans.delete(askKey);
    });
    return plan;
  };

  const planOf = async (
    row: LocalCatalogModel,
    snapshot: TenantCatalogSnapshot | undefined,
    sizes: Readonly<Record<string, ExpertSizes>> | undefined,
    expertMemory: string | number | undefined,
  ): Promise<EngineFitReport | null> => {
    try {
      const file = await store.fileOf?.(row.ref, snapshot);
      if (file === undefined) return null;
      const ask: FitReportAsk = {};
      if (isTenantAdapterRow(row) && row.source.kind === "tenant") {
        // The engine loads the adapter over its base: `fileOf` already answered the base's file
        // for this row, and the adapter's own folder comes from the same listing. Without it
        // there is no exact plan.
        const dir = await store.adapterDirOf?.(row.ref, snapshot);
        if (dir === undefined) return null;
        ask.loraAdapter = { dir, ...(row.source.architecture ? { architecture: row.source.architecture } : {}) };
      }
      if (modelHasExperts(row, sizes)) ask.kvDtype = EXPERT_KV_DTYPE;
      if (expertMemory !== undefined) ask.expertMemory = expertMemory;
      const plan = await planIn(file, ask);
      told.delete(row.ref);
      return plan;
    } catch (e) {
      const why = messageOf(e);
      if (told.get(row.ref) !== why) report(`[bfi] the fit plan of ${row.ref} could not be read, so whether it fits this machine goes by the estimate: ${why}`);
      told.set(row.ref, why);
      return null;
    }
  };

  return async (rows, snapshot, sizes, expertMemory) => {
    const found = await Promise.all(rows.map(async (row) => ({ ref: row.ref, plan: await planOf(row, snapshot, sizes, expertMemory) })));
    return Object.fromEntries(found.flatMap(({ ref, plan }) => (plan ? [[ref, plan]] : [])));
  };
}

/** `support` with the engine's fit reports of the downloaded models beside its CPU backend; unchanged when there are none. */
export function withFitReports(support: LocalDeviceSupport, fitReports: Readonly<Record<string, EngineFitReport>>): LocalDeviceSupport {
  const cpu = support.backends?.cpu;
  if (!cpu?.supported || Object.keys(fitReports).length === 0) return support;
  return { ...support, backends: { ...support.backends, cpu: { ...cpu, fitReports } } };
}
