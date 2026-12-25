import * as vscode from "vscode";
import { fetchAuthed } from "../bfApi";
import { roleRefusalError } from "../bfApi/roleRefusal";

/** The slice of `vscode.workspace.fs` publishing needs, so tests can inject a fake. */
export interface PublishFsPort {
  readDirectory(uri: vscode.Uri): Thenable<[string, vscode.FileType][]>;
  readFile(uri: vscode.Uri): Thenable<Uint8Array>;
}

export interface PublishAsset {
  /** POSIX path relative to the build folder. */
  path: string;
  bytes: Uint8Array;
}

export interface PublishResult {
  url: string;
  subdomain: string;
  versionToken?: string;
}

export const MAX_PUBLISH_FILES = 1000;
export const MAX_PUBLISH_BYTES = 20 * 1024 * 1024;
/** Build output folders, in the order they are tried. */
const BUILD_FOLDERS = ["dist", "build", "out"] as const;

export class PublishTooLargeError extends Error {
  constructor(readonly limit: "files" | "bytes") {
    super(limit === "files" ? `More than ${MAX_PUBLISH_FILES} files` : `More than ${MAX_PUBLISH_BYTES / (1024 * 1024)} MiB`);
    this.name = "PublishTooLargeError";
  }
}

/** The first of dist/, build/, out/ that exists under `folder`, else undefined. */
export async function resolveBuildFolder(fs: PublishFsPort, folder: vscode.Uri): Promise<vscode.Uri | undefined> {
  const entries = await fs.readDirectory(folder);
  const dirs = new Set(entries.filter(([, type]) => type & vscode.FileType.Directory).map(([name]) => name));
  const found = BUILD_FOLDERS.find((name) => dirs.has(name));
  return found ? vscode.Uri.joinPath(folder, found) : undefined;
}

/** Breadth-first walk of `root`, skipping symlinks; the files of each directory are read in parallel. */
export async function collectPublishAssets(fs: PublishFsPort, root: vscode.Uri): Promise<PublishAsset[]> {
  const assets: PublishAsset[] = [];
  let total = 0;
  let level: { uri: vscode.Uri; rel: string }[] = [{ uri: root, rel: "" }];
  while (level.length) {
    const next: { uri: vscode.Uri; rel: string }[] = [];
    for (const dir of level) {
      const files: { uri: vscode.Uri; rel: string }[] = [];
      for (const [name, type] of await fs.readDirectory(dir.uri)) {
        if (type & vscode.FileType.SymbolicLink) continue;
        const child = { uri: vscode.Uri.joinPath(dir.uri, name), rel: dir.rel ? `${dir.rel}/${name}` : name };
        if (type & vscode.FileType.Directory) next.push(child);
        else if (type & vscode.FileType.File) files.push(child);
      }
      if (assets.length + files.length > MAX_PUBLISH_FILES) throw new PublishTooLargeError("files");
      const read = await Promise.all(files.map(async (f) => ({ path: f.rel, bytes: await fs.readFile(f.uri) })));
      for (const asset of read) {
        total += asset.bytes.length;
        if (total > MAX_PUBLISH_BYTES) throw new PublishTooLargeError("bytes");
        assets.push(asset);
      }
    }
    level = next;
  }
  return assets;
}

/**
 * POST the assets to the project's publish route. Resolves `undefined` when signed out;
 * throws the route's own `error` message on a non-2xx response.
 */
export async function publishSite(
  secrets: vscode.SecretStorage,
  projectId: number,
  assets: PublishAsset[],
  subdomain?: string,
): Promise<PublishResult | undefined> {
  const form = new FormData();
  for (const asset of assets) form.append(asset.path, new Blob([asset.bytes as BlobPart]), asset.path);
  if (subdomain) form.append("subdomain", subdomain);
  const res = await fetchAuthed(secrets, `/api/ide/projects/${projectId}/publish`, { method: "POST", body: form });
  if (!res) return undefined;
  // error-logging: a non-JSON body falls back to the HTTP status in the error below.
  const body = (await res.json().catch(() => ({}))) as Partial<PublishResult> & { error?: string };
  // A Developer-role refusal reads as the localized role sentence, never the server's words.
  if (!res.ok) throw roleRefusalError(res.status, body) ?? new Error(body.error ?? `HTTP ${res.status}`);
  return body as PublishResult;
}
