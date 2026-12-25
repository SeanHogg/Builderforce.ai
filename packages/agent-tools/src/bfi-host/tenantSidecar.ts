/**
 * The tenant models' SIDECAR: `tenant/<artifactId>/manifest.json`, the artifact's §2
 * `ArtifactManifest` exactly as the API's artifact read returns it (docs/specs/own-model.md
 * §2). It is the ONE file that says a stored artifact is complete: the file store
 * (`modelFiles.ts`) writes it LAST, after every file of the artifact arrived and matched its
 * digest. `bfi ls` / `bfi serve` (builderforce-inference `manifest.rs`) recognise a tenant
 * artifact by it, and a process that never saw the artifact listing (the editor's `bfi`
 * worker, the agent runtime) derives the store's tenant rows from it
 * ({@link storedTenantRows}, through local-inference's `tenantRowsOfManifests`).
 *
 * Node only (fs).
 */
import { promises as fs, lstatSync, readdirSync, readFileSync, type Stats } from 'node:fs';
import * as path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { TENANT_MANIFEST_SIDECAR, fileDigestAlg, isArtifactFormat, isSafeArtifactPath, isSha256Hex, isTraceId, type ArtifactManifest } from '@builderforce/model-artifact';
import { isSafeArtifactId, tenantModelRef, tenantRowsOfManifests, type LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import { isMissing, isMissingDir, messageOf, reportStoreProblem, sweepOrphanParts, writeThroughPart, type RenameRetry } from './partFile.js';
import { createSidecarReads, type HeldManifest, type SidecarReads } from './sidecarReads.js';
import { manifestJsonProblem, parseManifestBytes } from './tenantManifestJson.js';
import { checkTenantPaths, collidingPaths, lstatOrMissing, tenantDir, TenantPathError, tenantRootSync } from './tenantPaths.js';

/** The sidecar file's name inside a tenant artifact's folder (`MANIFEST_FILE` in bfi's `manifest.rs`), and that folder. */
export { TENANT_MANIFEST_SIDECAR, tenantDir };

/** A whole number as bfi parses it (`u64`, kept within JS's safe range): a non-negative safe integer. */
const isWholeCount = (n: unknown): boolean => Number.isSafeInteger(n) && (n as number) >= 0;

/** A base's Hugging Face repo: one `org/name`, each part starting alphanumeric (bfi's `is_hf_repo`). */
const HF_REPO = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** An optional artifact ref (`adapterOf`, `base.artifactId`): absent, null, or a safe artifact id (bfi refuses any other string). */
const isOptionalArtifactId = (v: unknown): boolean => v === undefined || v === null || isSafeArtifactId(v);

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** An optional string field as serde reads `Option<String>`: absent, null, or a string. */
const isOptionalString = (v: unknown): boolean => v === undefined || v === null || typeof v === 'string';

/** `metrics` as bfi's `EvalSummary`: every field present, `rows` whole, `metrics` an object of optional numbers. */
function metricsProblem(metrics: unknown): string | undefined {
    if (!isObject(metrics)) return 'carries metrics that are not an object';
    const { suite, rows, scored, engine, artifactDigest } = metrics;
    if (typeof suite !== 'string' || typeof engine !== 'string' || typeof artifactDigest !== 'string' || typeof scored !== 'boolean') {
        return 'carries metrics without suite, scored, engine or artifactDigest';
    }
    if (!isWholeCount(rows)) return 'carries metrics whose rows is not a whole number';
    const scores = metrics.metrics;
    // Every value a finite number (null reads as absent), known key or not: bfi refuses any other.
    if (!isObject(scores) || Object.values(scores).some((v) => v !== null && !(typeof v === 'number' && Number.isFinite(v)))) {
        return 'carries metrics without a numeric metrics object';
    }
    return undefined;
}

/** `base` as bfi's `ArtifactBase`: `revision` and `fingerprint` required, `artifactId` a safe artifact id and `hfRepo` an `org/name` repo when present. */
function baseProblem(base: unknown): string | undefined {
    if (!isObject(base)) return 'carries a base that is not an object';
    if (typeof base.revision !== 'string' || typeof base.fingerprint !== 'string') return 'carries a base without revision or fingerprint';
    if (!isOptionalString(base.artifactId) || !isOptionalString(base.hfRepo)) return 'carries a base whose artifactId or hfRepo is not a string';
    if (!isOptionalArtifactId(base.artifactId)) return `carries a base artifactId ${JSON.stringify(base.artifactId)} that is not an artifact id`;
    if (typeof base.hfRepo === 'string' && !HF_REPO.test(base.hfRepo)) return `carries a base hfRepo ${JSON.stringify(base.hfRepo)} that is not an org/name repo`;
    return undefined;
}

/** One file entry: a safe path (the shared rule), a 64-lowercase-hex sha256, a whole size. Any digestAlg string is servable. */
function fileProblem(file: unknown): string | undefined {
    if (!isObject(file)) return 'lists a file that is not an object';
    if (!isSafeArtifactPath(file.path)) return `lists a file outside the artifact folder (${JSON.stringify(file.path)})`;
    if (!isSha256Hex(file.sha256)) return `lists ${file.path} without a 64-hex sha256`;
    if (!isWholeCount(file.bytes)) return `lists ${file.path} without a non-negative whole size`;
    if (!isOptionalString(file.digestAlg)) return `lists ${file.path} with a digestAlg that is not a string`;
    return undefined;
}

/**
 * Why `raw` is not a manifest the folder `artifactId` may hold, or undefined when it is — the
 * shape bfi's `manifest.rs` parses (serde's exact field requirements), field for field, and the
 * cases of the shared golden fixture (`packages/model-artifact/test-fixtures/manifest-golden.json`):
 * the folder's own id, a registry format, files that stay inside the folder. An unknown
 * `digestAlg` is valid (servable; only verification fails that file); a null `traceId` is absent.
 * Two paths that are one file on some platform (`model.gguf` and `MODEL.gguf`) are refused on
 * every platform: the second would overwrite the first, which then fails its own digest.
 */
export function tenantManifestProblem(artifactId: string, raw: unknown): string | undefined {
    if (!isObject(raw)) return 'is not a JSON object';
    // What serde_json refuses anywhere in the text, used field or not (tenantManifestJson.ts).
    const jsonProblem = manifestJsonProblem(raw);
    if (jsonProblem) return jsonProblem;
    const m = raw;
    if (!isSafeArtifactId(artifactId) || m.id !== artifactId) return `names artifact ${String(m.id)}, not this folder`;
    if (typeof m.architecture !== 'string' || typeof m.license !== 'string' || !Number.isSafeInteger(m.tenantId)) {
        return 'lacks a whole tenantId, an architecture or a license';
    }
    if (!isArtifactFormat(m.format)) return `has format ${String(m.format)}, not one of the contract's formats`;
    if (m.provenance !== undefined && !isObject(m.provenance)) return 'carries provenance that is not an object';
    if (isObject(m.provenance) && !['jobId', 'datasetId', 'datasetDigest'].every((k) => isOptionalString((m.provenance as Record<string, unknown>)[k]))) {
        return 'carries provenance whose fields are not strings';
    }
    if (!isOptionalString(m.adapterOf)) return 'carries an adapterOf that is not a string';
    if (!isOptionalArtifactId(m.adapterOf)) return `carries an adapterOf ${JSON.stringify(m.adapterOf)} that is not an artifact id`;
    if (m.base !== undefined && m.base !== null) {
        const problem = baseProblem(m.base);
        if (problem) return problem;
    }
    if (m.metrics !== undefined && m.metrics !== null) {
        const problem = metricsProblem(m.metrics);
        if (problem) return problem;
    }
    if (!Array.isArray(m.files) || m.files.length === 0) return 'lists no files';
    for (const file of m.files) {
        const problem = fileProblem(file);
        if (problem) return problem;
    }
    const collision = collidingPaths(m.files.map((file: { path: string }) => file.path));
    if (collision) return `duplicate file: ${collision.map((file) => JSON.stringify(file)).join(' and ')} are one file on some platforms`;
    if (m.traceId !== undefined && m.traceId !== null && !isTraceId(m.traceId)) return 'carries a traceId that is not a 32-hex trace id';
    return undefined;
}

/** What a sidecar's `bytes` hold for the folder `artifactId`: THE one parse-then-check. Unparseable bytes throw. */
function manifestOfBytes(artifactId: string, bytes: Uint8Array): HeldManifest {
    const raw = parseManifestBytes(bytes);
    const problem = tenantManifestProblem(artifactId, raw);
    return problem ? { problem } : { manifest: raw as ArtifactManifest };
}

/**
 * The manifests in the store, each checked against its folder; a bad one, or a folder bfi would
 * refuse, is reported and skipped. A folder without a manifest (a download in progress) is skipped
 * silently, as bfi skips it.
 */
function storedTenantManifests(dir: string, report: (line: string) => void, reads: SidecarReads<HeldManifest>): ArtifactManifest[] {
    let root: string;
    let ids: string[];
    try {
        root = tenantRootSync(dir);
        ids = readdirSync(root);
    } catch (e) {
        if (!isMissingDir(e)) report(`[bfi] tenant models unreadable in ${dir}: ${messageOf(e)}`);
        return [];
    }
    const manifests: ArtifactManifest[] = [];
    for (const id of ids) {
        const folder = path.join(root, id);
        let held: HeldManifest;
        try {
            const info = lstatSync(folder);
            if (info.isSymbolicLink()) {
                report(`[bfi] tenant folder ${JSON.stringify(id)} is a symlink (an artifact folder never is one); ignored`);
                continue;
            }
            if (!info.isDirectory()) continue;
            const marker = path.join(folder, TENANT_MANIFEST_SIDECAR);
            const stat = lstatSync(marker);
            if (!stat.isFile()) throw new Error('expected a regular manifest file');
            if (!isSafeArtifactId(id)) {
                report(`[bfi] tenant folder ${JSON.stringify(id)} is not an artifact id ([A-Za-z0-9_-]+); ignored`);
                continue;
            }
            held = reads.read(id, stat, () => manifestOfBytes(id, readFileSync(marker)));
        } catch (e) {
            // No manifest yet: a download in progress (or one that never completed).
            if (!isMissing(e)) report(`[bfi] tenant model ${id}: ${TENANT_MANIFEST_SIDECAR} unreadable: ${messageOf(e)}`);
            continue;
        }
        if ('problem' in held) report(`[bfi] tenant model ${id}: ${TENANT_MANIFEST_SIDECAR} ${held.problem}; ignored`);
        else manifests.push(held.manifest);
    }
    reads.keepOnly(ids);
    return manifests;
}

/**
 * The tenant models in the store, derived from their manifests — synchronous, so a per-call
 * `rows` reader can use it. A folder without a manifest (a download in progress) contributes
 * nothing; an unreadable or malformed one, or one whose row does not match its folder, is
 * reported and contributes nothing. A manifest no local engine runs (or an adapter whose base
 * is not resolvable) has no row.
 */
export function storedTenantRows(dir: string, report: (line: string) => void = reportStoreProblem): LocalCatalogModel[] {
    return rowsOfStored(storedTenantManifests(dir, report, createSidecarReads()), report);
}

/**
 * {@link storedTenantRows} for a host that asks again and again (the `rows` of a file store and its
 * engine): an unchanged sidecar is read once, and one synchronous burst of calls — an engine
 * asking every model's status — shares ONE scan. The share ends with the current microtask turn,
 * before any I/O can complete, so a model downloaded since the last call is always seen. While no
 * sidecar changed, every scan answers the SAME array: its rows (and what they report) are not rebuilt.
 */
export function storedTenantRowsReader(dir: string, report: (line: string) => void = reportStoreProblem): () => readonly LocalCatalogModel[] {
    const reads = createSidecarReads<HeldManifest>();
    let built: { manifests: readonly ArtifactManifest[]; rows: LocalCatalogModel[]; lines: string[] } | undefined;
    let shared = false;
    return () => {
        if (built && shared) return built.rows;
        const manifests = storedTenantManifests(dir, report, reads);
        // An unchanged sidecar is held as the same object, so identity says whether anything changed.
        if (built?.manifests.length !== manifests.length || manifests.some((m, i) => m !== built!.manifests[i])) {
            const lines: string[] = [];
            built = { manifests, rows: rowsOfStored(manifests, (line) => lines.push(line)), lines };
        }
        for (const line of built!.lines) report(line);
        shared = true;
        queueMicrotask(() => {
            shared = false;
        });
        return built!.rows;
    };
}

function rowsOfStored(manifests: readonly ArtifactManifest[], report: (line: string) => void): LocalCatalogModel[] {
    const rows = tenantRowsOfManifests(manifests, report);
    const byArtifact = new Map(rows.flatMap((row) => (row.source.kind === 'tenant' ? [[row.source.artifactId, row] as const] : [])));
    const out: LocalCatalogModel[] = [];
    for (const m of manifests) {
        const row = byArtifact.get(m.id);
        if (!row) {
            report(`[bfi] tenant model ${m.id}: ${m.format} has no local row here; ignored`);
            continue;
        }
        // A row claims only its own artifact's ref (an adapter's is a bfi ref, a model's its format's).
        const ref = tenantModelRef(m.id, m.format === 'lora-adapter' ? 'gguf' : m.format);
        if (row.ref !== ref) {
            report(`[bfi] tenant model ${m.id}: ${TENANT_MANIFEST_SIDECAR} does not describe this folder; ignored`);
            continue;
        }
        out.push(row);
    }
    return out;
}

/**
 * Whether the sidecar text on disk says the same manifest as `text`, compared PARSED — key order
 * and whitespace do not count. Unparseable text is not the same manifest (reported; the caller's
 * rename refusal is then the error that surfaces).
 */
export function sameManifestText(onDisk: string, text: string, report: (line: string) => void = reportStoreProblem): boolean {
    let stored: unknown;
    try {
        stored = JSON.parse(onDisk);
    } catch (e) {
        report(`[bfi] the held-open ${TENANT_MANIFEST_SIDECAR} is not JSON: ${messageOf(e)}`);
        return false;
    }
    return isDeepStrictEqual(stored, JSON.parse(text));
}

/**
 * Write `manifest` as its folder's sidecar: the LAST write of a download, once every file is
 * verified. `retry` is the blocked-rename backoff (`renameOverTarget`), injectable for tests.
 */
export async function writeTenantManifest(dir: string, manifest: ArtifactManifest, retry: RenameRetry = {}): Promise<void> {
    const problem = tenantManifestProblem(manifest.id, manifest);
    if (problem || !isSafeArtifactId(manifest.id)) throw new Error(`tenant_manifest_invalid: ${manifest.id}: ${problem ?? 'unsafe id'}`);
    const target = path.join(await checkTenantPaths(dir, manifest.id, []), TENANT_MANIFEST_SIDECAR);
    // A linked manifest is replaced, never written through: the link itself goes first, since a
    // rename cannot replace a directory link on Windows.
    if ((await lstatOrMissing(target))?.isSymbolicLink()) await fs.unlink(target);
    // Written through its own part file (`<manifest>.part-<pid>-<nonce>`), then renamed: a reader
    // never sees a half-written manifest, two writers never share one, and a crashed writer's
    // part is an orphan swept here before the next write.
    await sweepOrphanParts(target);
    const text = JSON.stringify(manifest);
    // A held-open sidecar (EPERM/EBUSY/EACCES on Windows, still refused after the backoff) that
    // already says this same manifest — in any key order — stands.
    const sameManifest = async (): Promise<boolean> => {
        const onDisk = await fs.readFile(target, 'utf8').catch((e: unknown) => {
            if (isMissing(e)) return undefined;
            throw e;
        });
        return onDisk !== undefined && sameManifestText(onDisk, text);
    };
    await writeThroughPart(target, (part) => fs.writeFile(part, text, { flag: 'wx' }), sameManifest, retry);
}

/** What a store's status reads remember of its sidecars: two reads of one unchanged sidecar share one promise. */
export type ReadyReads = SidecarReads<Promise<HeldManifest>>;

/** The sidecar at `marker`, whose stat is `stat`, read once per version; a read failure is thrown and never remembered. */
async function readManifest(id: string, marker: string, stat: Stats, reads: ReadyReads): Promise<HeldManifest> {
    const held = reads.read(id, stat, async () => {
        const bytes = await fs.readFile(marker);
        try {
            return manifestOfBytes(id, bytes);
        } catch (e) {
            return { problem: messageOf(e) };
        }
    });
    try {
        return await held;
    } catch (e) {
        reads.forget(id, held);
        throw e;
    }
}

/** A marker counts only if it describes this row and all its payload sizes match. `reads` is the caller's memory between calls. */
export async function tenantFilesReady(
    dir: string,
    id: string,
    files: readonly string[],
    expected?: ArtifactManifest,
    reads: ReadyReads = createSidecarReads(),
): Promise<boolean> {
    const folder = await checkTenantPaths(dir, id, files);
    const marker = path.join(folder, TENANT_MANIFEST_SIDECAR);
    try {
        const stat = await manifestStat(marker);
        if (!stat) return false;
        const held = await readManifest(id, marker, stat, reads);
        if ('problem' in held) {
            reportStoreProblem(`[bfi] tenant model ${id}: invalid manifest: ${held.problem}`);
            return false;
        }
        const stored = held.manifest;
        const entries = new Map(stored.files.map(file => [file.path, file]));
        if (entries.size !== files.length || entries.size !== stored.files.length || new Set(files).size !== files.length) return false;
        // Offline workers only have the sidecar. A connected host can also detect an outdated
        // download without rehashing gigabytes whenever the picker refreshes.
        if (expected) {
            if (expected.id !== id || expected.tenantId !== stored.tenantId || expected.format !== stored.format) return false;
            if (!Array.isArray(expected.files) || expected.files.length !== entries.size) return false;
            for (const file of expected.files) {
                const cached = entries.get(file.path);
                if (!cached || file.bytes !== cached.bytes || file.sha256 !== cached.sha256 || fileDigestAlg(file) !== fileDigestAlg(cached)) return false;
            }
        }
        for (const file of files) {
            const info = await fs.lstat(path.join(folder, file));
            // The manifest's size is the only size rule: an empty file it lists as empty is complete.
            if (!info.isFile() || info.size !== entries.get(file)?.bytes) return false;
        }
        return true;
    } catch (e) {
        if (isMissing(e)) return false;
        throw e;
    }
}

/** The stat of the manifest at `marker`, or undefined when there is none yet (size 0 = none). A linked one is refused, never read. */
async function manifestStat(marker: string): Promise<Stats | undefined> {
    const stat = await lstatOrMissing(marker);
    if (stat?.isSymbolicLink()) throw new TenantPathError('the manifest is a symlink');
    return stat?.isFile() && stat.size > 0 ? stat : undefined;
}

/** Whether the tenant artifact `artifactId` has no manifest in `dir` yet. A missing file is an answer; any other failure is thrown. */
export async function tenantManifestMissing(dir: string, artifactId: string): Promise<boolean> {
    return !(await manifestStat(path.join(tenantDir(dir, artifactId), TENANT_MANIFEST_SIDECAR)));
}
