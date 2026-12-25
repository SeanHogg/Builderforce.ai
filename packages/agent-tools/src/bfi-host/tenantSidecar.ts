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
import { promises as fs, lstatSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { TENANT_MANIFEST_SIDECAR, isArtifactFormat, isSafeArtifactPath, isSha256Hex, isTraceId, type ArtifactManifest } from '@builderforce/model-artifact';
import { isSafeArtifactId, tenantModelRef, tenantRowsOfManifests, type LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import { isMissing, messageOf, reportStoreProblem, sweepOrphanParts, writeThroughPart, type RenameRetry } from './partFile.js';
import { manifestJsonProblem, parseManifestBytes } from './tenantManifestJson.js';

/** The sidecar file's name inside a tenant artifact's folder (`MANIFEST_FILE` in bfi's `manifest.rs`). */
export { TENANT_MANIFEST_SIDECAR };

/** A tenant artifact's folder in the store: `tenant/<artifactId>/` (bfi lists it recursively). */
export function tenantDir(dir: string, artifactId: string): string {
    return path.join(dir, 'tenant', artifactId);
}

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
    if (m.traceId !== undefined && m.traceId !== null && !isTraceId(m.traceId)) return 'carries a traceId that is not a 32-hex trace id';
    return undefined;
}

/**
 * Why the store entry `tenant/<id>` (which holds a manifest) is not an artifact folder, or
 * undefined — as bfi refuses it (`validate::stored`, `ArtifactFile::path_in`): its name is not an
 * artifact id, or it is a symlink.
 */
function tenantFolderProblem(folder: string, id: string): string | undefined {
    if (!isSafeArtifactId(id)) return 'is not an artifact id ([A-Za-z0-9_-]+)';
    if (lstatSync(folder).isSymbolicLink()) return 'is a symlink (an artifact folder never is one)';
    return undefined;
}

/**
 * The manifests in the store, each checked against its folder; a bad one, or a folder bfi would
 * refuse, is reported and skipped. A folder without a manifest (a download in progress) is skipped
 * silently, as bfi skips it.
 */
function storedTenantManifests(dir: string, report: (line: string) => void): ArtifactManifest[] {
    let ids: string[];
    try {
        ids = readdirSync(path.join(dir, 'tenant'));
    } catch (e) {
        if (!isMissing(e)) report(`[bfi] tenant models unreadable in ${dir}: ${messageOf(e)}`);
        return [];
    }
    const manifests: ArtifactManifest[] = [];
    for (const id of ids) {
        const folder = tenantDir(dir, id);
        let raw: unknown;
        try {
            const bytes = readFileSync(path.join(folder, TENANT_MANIFEST_SIDECAR));
            const folderProblem = tenantFolderProblem(folder, id);
            if (folderProblem) {
                report(`[bfi] tenant folder ${JSON.stringify(id)} ${folderProblem}; ignored`);
                continue;
            }
            raw = parseManifestBytes(bytes);
        } catch (e) {
            // No manifest yet: a download in progress (or one that never completed).
            if (!isMissing(e)) report(`[bfi] tenant model ${id}: ${TENANT_MANIFEST_SIDECAR} unreadable: ${messageOf(e)}`);
            continue;
        }
        const problem = tenantManifestProblem(id, raw);
        if (problem) report(`[bfi] tenant model ${id}: ${TENANT_MANIFEST_SIDECAR} ${problem}; ignored`);
        else manifests.push(raw as ArtifactManifest);
    }
    return manifests;
}

/**
 * The tenant models in the store, derived from their manifests — synchronous, so a per-call
 * `rows` reader can use it. A folder without a manifest (a download in progress) contributes
 * nothing; an unreadable or malformed one, or one whose row does not match its folder, is
 * reported and contributes nothing. A manifest no local engine runs (or an adapter whose base
 * is not resolvable) has no row.
 */
export function storedTenantRows(dir: string, report: (line: string) => void = (line) => console.error(line)): LocalCatalogModel[] {
    const manifests = storedTenantManifests(dir, report);
    const rows = tenantRowsOfManifests(manifests);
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
    const target = path.join(tenantDir(dir, manifest.id), TENANT_MANIFEST_SIDECAR);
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

/** Whether the tenant artifact `artifactId` has no manifest in `dir` yet (size 0 = absent). ENOENT is missing; any other failure is thrown. */
export async function tenantManifestMissing(dir: string, artifactId: string): Promise<boolean> {
    try {
        const stat = await fs.stat(path.join(tenantDir(dir, artifactId), TENANT_MANIFEST_SIDECAR));
        return !stat.isFile() || stat.size === 0;
    } catch (e) {
        if (isMissing(e)) return true;
        throw e;
    }
}
