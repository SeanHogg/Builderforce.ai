/**
 * The signed-in tenant's OWN models as local catalog rows (own-model spec section 4,
 * "Route"), for the editor: the host bfi runtime serves them (`tenantRows`) and the model
 * picker lists them beside the other on-device rows.
 *
 * Read from the platform's artifact listing (`GET /api/models/artifacts`) and the registered
 * models (`GET /api/llm/models`, for the names the tenant gave them), then mapped by the ONE
 * pure projection `tenantCatalogRows`. The answer is cached through the extension's ONE
 * `ttlCache`; the last answer stays readable synchronously (`rows()`), because the host
 * store and the picker read rows per call and cannot await. Signed out = no rows. A failed
 * read is reported and keeps the last answer (a flaky network must not unlist a model that
 * is already on disk). A read that got no answer (signed out, or the key exchange unreachable)
 * keeps it too and is never cached: `readFor()` says which workspace the answer was read for.
 * What this machine makes of a listing (downloaded, can run here, routable) is `tenantModelJudge.ts`.
 *
 * Free of `vscode` (the authenticated reader and the store are injected), so it is unit
 * tested in the harness.
 */
import { randomTraceId, tenantCatalogRows, type LocalCatalogModel, type LocalModel, type TenantArtifactListing } from "@seanhogg/builderforce-local-inference";
import { downloadTraceOf, isTraceId, type ArtifactDigestAlg, type ArtifactManifest } from "@builderforce/model-artifact";
import { ttlCache } from "../localFirst/ttlCache";
import { messageOf } from "../shared/messageOf";
import { NO_REGISTERED_MODELS, registeredModelsOf, type RegisteredModelView, type RegisteredModels } from "./registeredModels";
import { createTenantModelJudge, type TenantListing, type TenantModelJudgeDeps, type TenantStanding } from "./tenantModelJudge";
import { tenantRoutingOf, type TenantModelRoutingView, type TenantRoutingEntry } from "./tenantRouting";

export { tenantPickerModel } from "./tenantModelJudge";

/** The listing routes, relative to the API base. */
export const TENANT_ARTIFACTS_PATH = "/api/models/artifacts";
export const TENANT_MODELS_PATH = "/api/llm/models";

/** Five minutes: a publish forces a refresh, so this only bounds a change made elsewhere. */
export const TENANT_ROWS_TTL_MS = 5 * 60_000;

/** The part of one artifact view (`artifactView` on the API) a row needs. */
export interface TenantArtifactView {
  id?: unknown;
  format?: unknown;
  architecture?: unknown;
  /** A LoRA adapter's base: `adapterOf`, else `baseArtifactId`, else the hub repo `baseHfRepo` (bfi's order). */
  adapterOf?: unknown;
  baseArtifactId?: unknown;
  baseHfRepo?: unknown;
  traceId?: unknown;
  /** The §2 `ArtifactManifest`: the store verifies the files against it and writes it as the artifact's `manifest.json`. */
  manifest?: { id?: unknown; traceId?: unknown; files?: Array<{ path?: unknown; bytes?: unknown; sha256?: unknown; digestAlg?: unknown }> } | null;
  /** The artifact passed the promotion gate (routing reads it: `tenantRouting.ts`). */
  promoted?: unknown;
}

/** The part of one registered model (`tenantModelView`) a row needs: its name, the roles it opted into, and the refs it is known by. */
export interface TenantModelView extends TenantModelRoutingView, RegisteredModelView {
  name?: unknown;
  artifactId?: unknown;
}

export interface TenantModelRowsDeps extends TenantModelJudgeDeps {
  /** The authenticated JSON read (current workspace); undefined when signed out or the session could not be reached. */
  fetchJson<T>(path: string): Promise<T | undefined>;
  /** The workspace those reads act as, once one is known. */
  tenantId?(): number | undefined;
  ttlMs?: number;
}

export interface TenantModelRows {
  /** The last answer, synchronously: what the host store and engine serve. */
  rows(): readonly LocalCatalogModel[];
  /** The servable rows as picker models (`state` says whether the files are downloaded). */
  localModels(): readonly LocalModel[];
  /** Each row's routing facts (roles, promoted), synchronously: what role routing reads. */
  routing(): readonly TenantRoutingEntry[];
  /** The refs and projects the workspace's registered models show to be its own, from the last answer. */
  registered(): RegisteredModels;
  /** The workspace whose artifacts and registered models were both read; undefined until they are. A model they do not name is not its own. */
  readFor(): number | undefined;
  /** An artifact's §2 manifest from the last answer, synchronously: what the host store downloads against. */
  manifestOf(artifactId: string): ArtifactManifest | undefined;
  /**
   * Re-read when the cached answer is stale (after a {@link reset} it always is): what the editor does by itself, at its start
   * and on a session change. With `asked` the person asked for the models: read now, and ask the engine what fits this machine
   * even when no model is downloaded. Concurrent calls share one read, but an `asked` one never settles for a read that is not.
   * Resolves true when the rows changed.
   */
  refresh(asked?: boolean): Promise<boolean>;
  /**
   * The store or the listing just changed (a download landed): re-read with a read that STARTS
   * after this call. A read already in flight began before the change, so it is awaited and a
   * fresh one follows; concurrent calls share that one follow-up. Resolves true when either read
   * changed the rows.
   */
  refreshAfterChange(): Promise<boolean>;
  /** Drop the answer and the traces minted for it (signed out / another workspace): rows read as none until the next refresh. */
  reset(): void;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.length > 0 ? v : undefined);

/** The traces ONE signed-in session minted, by artifact id, for artifacts the API listed without one. */
export interface TenantTraceSession {
  readonly minted: Map<string, string>;
}

const newTraceSession = (): TenantTraceSession => ({ minted: new Map() });

/** The session in force. `reset()` replaces it whole; a read keeps the one it started under, so a late one writes only there. */
let traceSession = newTraceSession();

/** The journey trace of `artifactId`: the listed one, else one minted once per session, so the route, download and decode spans share it. */
export function tenantTraceId(artifactId: string, listed?: string, session: TenantTraceSession = traceSession): string {
  if (isTraceId(listed)) return listed;
  let trace = session.minted.get(artifactId);
  if (!trace) session.minted.set(artifactId, (trace = randomTraceId()));
  return trace;
}

/** One artifact view as the listing `tenantCatalogRows` maps; null when it is not a usable view. */
export function tenantListingOf(view: TenantArtifactView, names: ReadonlyMap<string, string>, session?: TenantTraceSession): TenantArtifactListing | null {
  const id = str(view.id);
  const format = str(view.format);
  if (!id || !format) return null;
  const files = (view.manifest?.files ?? []).flatMap((f) => {
    const path = str(f.path);
    if (!path || typeof f.bytes !== "number") return [];
    const sha256 = str(f.sha256);
    // Passed through AS LISTED: an algorithm this build cannot verify must reach `expectedArtifactDigest`,
    // which refuses it (`artifact_digest_alg_missing`). Dropping it would read as "absent = plain sha256".
    const digestAlg = str(f.digestAlg) as ArtifactDigestAlg | undefined;
    return [{ path, bytes: f.bytes, ...(sha256 ? { sha256 } : {}), ...(digestAlg ? { digestAlg } : {}) }];
  });
  const label = names.get(id);
  const architecture = str(view.architecture);
  const traceId = tenantTraceId(id, downloadTraceOf({ traceId: str(view.manifest?.traceId) }, str(view.traceId)), session);
  const baseArtifactId = str(view.baseArtifactId);
  const adapterOf = str(view.adapterOf);
  const baseHfRepo = str(view.baseHfRepo);
  return {
    id,
    format,
    files,
    ...(label ? { label } : {}),
    ...(architecture ? { architecture } : {}),
    traceId,
    ...(adapterOf ? { adapterOf } : {}),
    ...(baseArtifactId ? { baseArtifactId } : {}),
    ...(baseHfRepo ? { baseHfRepo } : {}),
  };
}

/** The tenant listing (artifacts plus the names of the registered models over them) as rows. */
export function tenantRowsOf(artifacts: readonly TenantArtifactView[], models: readonly TenantModelView[], session?: TenantTraceSession): LocalCatalogModel[] {
  const names = new Map<string, string>();
  for (const m of models) {
    const artifactId = str(m.artifactId);
    const name = typeof m.name === "string" ? m.name.trim() : "";
    if (artifactId && name && !names.has(artifactId)) names.set(artifactId, name);
  }
  const listings = artifacts.map((a) => tenantListingOf(a, names, session)).filter((l): l is TenantArtifactListing => l !== null);
  return tenantCatalogRows(listings);
}

/** The listing's §2 manifests by artifact id: a view's manifest that names its own artifact (the store checks the rest). */
export function tenantManifestsOf(artifacts: readonly TenantArtifactView[]): ReadonlyMap<string, ArtifactManifest> {
  const out = new Map<string, ArtifactManifest>();
  for (const view of artifacts) {
    const id = str(view.id);
    if (id && view.manifest && view.manifest.id === id) out.set(id, view.manifest as unknown as ArtifactManifest);
  }
  return out;
}

/**
 * What the store checks each row against: {@link tenantManifestsOf}, plus a manifest that does NOT name
 * its own artifact, reported here. The store refuses that one (not ready, no download); leaving it out
 * would read as "no listing to compare with", the offline case, and could answer ready.
 */
function storeManifestsOf(artifacts: readonly TenantArtifactView[], report: (line: string) => void): ReadonlyMap<string, ArtifactManifest> {
  const out = new Map(tenantManifestsOf(artifacts));
  for (const view of artifacts) {
    const id = str(view.id);
    if (!id || !view.manifest || out.has(id)) continue;
    report(`[models] tenant model ${id}: its listed manifest names artifact ${String(view.manifest.id)}; unavailable`);
    out.set(id, view.manifest as unknown as ArtifactManifest);
  }
  return out;
}

/** Whether a picker shows `a` and `b` alike: the state, why it cannot run, and whether it runs from disk. */
const sameStanding = (a: LocalModel, b: LocalModel | undefined): boolean =>
  a.state === b?.state && a.reason === b?.reason && a.readsFromDisk === b?.readsFromDisk;

const sameRefs = (a: readonly { ref: string }[], b: readonly { ref: string }[]): boolean =>
  a.length === b.length && a.every((row, i) => row.ref === b[i]?.ref);

/** What the platform said of the tenant's models. */
interface Listing extends TenantListing {
  registered: RegisteredModels;
  readFor?: number | undefined;
}

/** A listing, and what this machine makes of it. */
type Answer = Listing & TenantStanding;

const NO_ANSWER: Answer = { rows: [], models: [], routingFacts: [], routing: [], registered: NO_REGISTERED_MODELS, manifests: new Map() };

const KEY = "tenant";

/** The editor's ONE instance, installed at activation; none (no rows) before that. */
let installed: TenantModelRows | undefined;

/** Install the editor's instance (activation); returns the uninstall. */
export function installTenantModelRows(rows: TenantModelRows): () => void {
  installed = rows;
  return () => {
    if (installed === rows) installed = undefined;
  };
}

/** The tenant's picker models, synchronously (the settings reader `getLocalModelsConfig` reads this). */
export function tenantLocalModels(): readonly LocalModel[] {
  return installed?.localModels() ?? [];
}

/** The installed instance (role routing reads its rows, models and routing facts); none before activation. */
export function installedTenantModelRows(): TenantModelRows | undefined {
  return installed;
}

/** Whether `ref` is a tenant model that cannot run here (its fit, as of the last read): never downloaded, never decoded. */
export function isUnsupportedTenantModel(ref: string): boolean {
  return tenantLocalModels().some((model) => model.ref === ref && model.state === "unsupported");
}

/** The row a download of `ref` fetches; none for a model that could never run here ({@link isUnsupportedTenantModel}). */
export function downloadableTenantRow(ref: string): LocalCatalogModel | undefined {
  return isUnsupportedTenantModel(ref) ? undefined : installed?.rows().find((row) => row.ref === ref);
}

export function createTenantModelRows(deps: TenantModelRowsDeps): TenantModelRows {
  const cache = ttlCache<string, Answer>(deps.ttlMs ?? TENANT_ROWS_TTL_MS);
  let last: Answer = NO_ANSWER;
  let inflight: Promise<boolean> | undefined;
  /** Whether the read in flight is one the person asked for. */
  let inflightAsked = false;
  let generation = 0;
  const judge = createTenantModelJudge(deps);
  const reportUnreadable = (e: unknown): void => deps.report(`[models] tenant models unreadable; keeping the last list: ${messageOf(e)}`);

  /** What the platform lists now; `complete` when both routes answered. Undefined when it gave no listing. */
  const readListing = async (): Promise<{ listing: Listing; complete: boolean } | undefined> => {
    // Taken before the first await: a read that outlives a reset mints nothing for the session after it.
    const session = traceSession;
    const [artifacts, models] = await Promise.all([
      deps.fetchJson<{ artifacts?: TenantArtifactView[] }>(TENANT_ARTIFACTS_PATH),
      deps.fetchJson<{ models?: TenantModelView[] }>(TENANT_MODELS_PATH),
    ]);
    // Signed out (its reset emptied the rows), or the session is unreachable: not an answer, so nothing is concluded from it.
    if (!artifacts) return undefined;
    // Asked after the reads: they are what signs the editor in, and a workspace switch during them drops this read.
    const readFor = models ? deps.tenantId?.() : last.readFor;
    const rows = tenantRowsOf(artifacts.artifacts ?? [], models?.models ?? [], session);
    const manifests = storeManifestsOf(artifacts.artifacts ?? [], deps.report);
    const routingFacts = tenantRoutingOf(rows, artifacts.artifacts ?? [], models?.models ?? []);
    const registered = models ? registeredModelsOf(models.models ?? []) : last.registered;
    return { listing: { rows, routingFacts, registered, manifests, readFor }, complete: models !== undefined };
  };

  /** The answer to publish, if any. Where the platform gives no listing and the person asked, the last one is judged again:
   *  the memory or the GPU may have changed since, and a refusal must not outlive its cause for want of a network. */
  const read = async (asked: boolean): Promise<{ answer: Answer; complete: boolean } | undefined> => {
    const started = generation;
    const got = await readListing().catch((e: unknown) => reportUnreadable(e));
    if (got) return { answer: { ...got.listing, ...(await judge(got.listing, asked)) }, complete: got.complete };
    if (!asked || started !== generation || last.rows.length === 0) return undefined;
    const listing = last;
    // What was cached is no longer the newest word: the next refresh reads the listing.
    cache.invalidate();
    return { answer: { ...listing, ...(await judge(listing, asked)) }, complete: false };
  };

  const refresh = (asked = false): Promise<boolean> => {
    if (!asked && cache.get(KEY)) return Promise.resolve(false);
    if (inflight) return asked && !inflightAsked ? refreshAfterChange() : inflight;
    const started = generation;
    inflightAsked = asked;
    const pending: Promise<boolean> = read(asked)
      .then((got) => {
        // A reset while this read was in flight belongs to another session: drop it.
        if (!got || started !== generation) return false;
        const { answer, complete } = got;
        const changed = !sameRefs(answer.rows, last.rows) || !sameRefs(answer.models, last.models) || answer.models.some((m, i) => !sameStanding(m, last.models[i]))
          || JSON.stringify(answer.routing) !== JSON.stringify(last.routing);
        last = answer;
        if (complete) cache.set(KEY, answer);
        return changed;
      })
      .catch((e: unknown) => {
        reportUnreadable(e);
        return false;
      })
      .finally(() => {
        if (inflight === pending) inflight = undefined;
      });
    inflight = pending;
    return pending;
  };

  /** The one fresh read queued behind a read that was in flight when a change landed. */
  let followUp: Promise<boolean> | undefined;
  const refreshAfterChange = (): Promise<boolean> => {
    const earlier = inflight;
    if (!earlier) return refresh(true);
    if (followUp) return followUp;
    const started = generation;
    const queued: Promise<boolean> = earlier
      .then(async (earlierChanged) => {
        if (followUp === queued) followUp = undefined;
        // A reset since: that session's next refresh reads for it, not this one.
        if (started !== generation) return false;
        return (await refresh(true)) || earlierChanged;
      });
    followUp = queued;
    return queued;
  };

  return {
    rows: () => last.rows,
    localModels: () => last.models,
    routing: () => last.routing,
    registered: () => last.registered,
    readFor: () => last.readFor,
    manifestOf: (artifactId) => last.manifests.get(artifactId),
    refresh,
    refreshAfterChange,
    reset() {
      generation++;
      followUp = undefined;
      // The next refresh reads afresh rather than joining a read for the session that ended.
      inflight = undefined;
      cache.invalidate();
      last = NO_ANSWER;
      // Another tenant may list the same legacy id: its journey is not the ended session's.
      traceSession = newTraceSession();
    },
  };
}
