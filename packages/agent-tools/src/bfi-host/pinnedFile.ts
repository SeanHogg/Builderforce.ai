/**
 * A catalog model whose row pins its file (`HfFilePin`): only the file with that sha256 is loaded as the model, wherever it
 * came from — a download, a copy that was already in the store, or a file the host was pointed at.
 *
 * Hashing a model takes seconds, so a file's sha256 is remembered by file identity, size and timestamps: in this process, and in a
 * small record under the store's folder for the next start. A file replaced since has another identity and is read again.
 *
 * Node only (fs, crypto).
 */
import { createHash } from 'node:crypto';
import { promises as fs, statSync, type BigIntStats } from 'node:fs';
import * as path from 'node:path';
import type { HfFilePin, LocalCatalogModel } from '@seanhogg/builderforce-local-inference';
import type { HfOpenedModel } from '@seanhogg/builderforce-local-inference/model-store';
import { MODEL_FILE_REFUSED } from '../knowledge/index/embeddingRefused.js';
import { sha256OfFile } from './fileDigest.js';
import { isMissing, messageOf, reportStoreProblem, writeThroughPart } from './partFile.js';

/** The folder under the store that holds one record per checked file. */
export const FILE_DIGESTS_DIR = '.file-digests';

interface FileRecord {
    path: string;
    size: number;
    identity: string;
    sha256: string;
}

type FileState = Omit<FileRecord, 'sha256'>;

export interface FileDigests {
    /** Whether `file` has the pinned sha256. False for a missing file; a wrong size is told without reading it. */
    matches(file: string, pin: { sha256: string; bytes: number }): Promise<boolean>;
    /** Says once per file state that `file` is not the pinned one, without holding up whoever opens it. */
    tellOther(file: string, pin: { sha256: string; bytes: number }, label: string): void;
}

function fileIdentity({ dev, ino, ctimeNs, mtimeNs }: BigIntStats): string {
    return [dev, ino, ctimeNs, mtimeNs].join(':');
}

/** Custom files are never identified by a catalog key. */
export function suppliedFileStamp(file: string): string | undefined {
    try {
        const stat = statSync(file, { bigint: true });
        return stat.isFile() ? `${path.resolve(file)}@${stat.size}:${fileIdentity(stat)}` : undefined;
    } catch (error) {
        if (!isMissing(error)) reportStoreProblem('custom model stamp: ' + messageOf(error));
        return undefined;
    }
}

async function stateOf(file: string): Promise<FileState | undefined> {
    try {
        const stat = await fs.stat(file, { bigint: true });
        return { path: path.resolve(file), size: Number(stat.size), identity: fileIdentity(stat) };
    } catch (e) {
        if (isMissing(e)) return undefined;
        throw e;
    }
}

const isOf = (record: FileRecord | undefined, now: FileState): record is FileRecord =>
    record?.path === now.path && record.size === now.size && record.identity === now.identity && typeof record.sha256 === 'string';

/** The digests of files on this machine, recorded under `storeDir`; without one they are remembered for this process only. */
export function createFileDigests(storeDir?: string, report: (line: string) => void = reportStoreProblem): FileDigests {
    const known = new Map<string, FileRecord>();
    const reading = new Map<string, Promise<string>>();
    const recordFile = (of: FileState): string | undefined =>
        storeDir && path.join(storeDir, FILE_DIGESTS_DIR, `${createHash('sha256').update(of.path).digest('hex')}.json`);

    const recorded = async (now: FileState): Promise<string | undefined> => {
        const held = known.get(now.path);
        if (isOf(held, now)) return held.sha256;
        const from = recordFile(now);
        if (!from) return undefined;
        try {
            const record = JSON.parse(await fs.readFile(from, 'utf8')) as FileRecord;
            if (!isOf(record, now)) return undefined;
            known.set(now.path, record);
            return record.sha256;
        } catch (e) {
            if (!isMissing(e)) report(`[bfi] the record of ${now.path} is unreadable, so the file is read again: ${messageOf(e)}`);
            return undefined;
        }
    };

    const record = async (now: FileState, sha256: string): Promise<void> => {
        const entry: FileRecord = { ...now, sha256 };
        known.set(now.path, entry);
        const to = recordFile(now);
        if (!to) return;
        try {
            await fs.mkdir(path.dirname(to), { recursive: true });
            await writeThroughPart(to, (part) => fs.writeFile(part, JSON.stringify(entry), { flag: 'wx' }));
        } catch (e) {
            report(`[bfi] the check of ${now.path} could not be recorded, so the next start reads the file again: ${messageOf(e)}`);
        }
    };

    const read = async (now: FileState): Promise<string> => {
        const sha256 = await sha256OfFile(now.path);
        const after = await stateOf(now.path);
        if (after?.size !== now.size || after.identity !== now.identity) throw new Error(`${now.path} changed while it was being checked`);
        await record(now, sha256);
        return sha256;
    };

    const matches: FileDigests['matches'] = async (file, pin) => {
        const now = await stateOf(file);
        if (now?.size !== pin.bytes) return false;
        const sha256 = await recorded(now);
        if (sha256) return sha256 === pin.sha256;
        const key = JSON.stringify(now);
        let digest = reading.get(key);
        if (!digest) {
            digest = read(now).finally(() => reading.delete(key));
            reading.set(key, digest);
        }
        return (await digest) === pin.sha256;
    };
    const told = new Set<string>();

    return {
        matches,
        tellOther(file, pin, label) {
            const check = async (): Promise<void> => {
                const key = JSON.stringify(await stateOf(file));
                if (told.has(key)) return;
                told.add(key);
                if (!(await matches(file, pin))) report(`[bfi] ${file} is not the published ${label} file (its sha256 is not ${pin.sha256}). It is still used. Remove it to download the published file`);
            };
            check().catch((e: unknown) => report(`[bfi] ${file} could not be checked against the published ${label} file: ${messageOf(e)}`));
        },
    };
}

/** The pin of a catalog row, with the size its file has; undefined for a row without one. */
export function pinOf(row: LocalCatalogModel | undefined): (HfFilePin & { bytes: number }) | undefined {
    return row?.source.kind === 'hf-file' && row.source.pin ? { ...row.source.pin, bytes: row.bytes } : undefined;
}

/**
 * `open()`, the bytes of `file`, as the model `row` names. Of a pinned row only the pinned file is opened: checked before, and
 * again once it is open, so a file swapped in between is not served either. A pin that `keepsOther` opens any file, and only
 * tells of another one, unless it was `supplied` (somebody pointed the host at it on purpose).
 */
export async function openAsPinned(row: LocalCatalogModel | undefined, file: string, digests: FileDigests, open: () => Promise<HfOpenedModel>, supplied = false): Promise<HfOpenedModel> {
    const pin = pinOf(row);
    if (!pin) return open();
    if (!(await stateOf(file))) {
        if (pin.keepsOther) return open();
        throw new Error(`model_not_downloaded: ${row!.ref}`);
    }
    if (pin.keepsOther) {
        if (!supplied) digests.tellOther(file, pin, row!.label);
        return open();
    }
    const refused = (): Error => new Error(
        `${MODEL_FILE_REFUSED}: ${file} is not the published ${row!.label} file (its sha256 is not ${pin.sha256}). ` +
        'It is left as it is and not used. Move it away to download the published file, or point the setting at that file',
    );
    if (!(await digests.matches(file, pin))) throw refused();
    const opened = await open();
    if (await digests.matches(file, pin)) return opened;
    await opened.stream.cancel();
    throw refused();
}
