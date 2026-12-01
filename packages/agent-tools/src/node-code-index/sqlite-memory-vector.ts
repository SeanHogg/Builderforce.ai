interface ExtensionHost {
  enableLoadExtension(allow: boolean): void;
  loadExtension(path: string): void;
}

/** Persisted SQLite memory vectors store their original JSON array. */
export function parseSqliteMemoryEmbedding(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw) as number[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function sqliteMemoryVectorBlob(embedding: readonly number[]): Buffer {
  return Buffer.from(new Float32Array(embedding).buffer);
}

/** The host supplies its optional sqlite-vec module so native dependencies resolve from that host. */
export async function loadSqliteVecExtension<T extends ExtensionHost>(params: {
  db: T;
  extensionPath?: string;
  loadModule(): Promise<{ getLoadablePath(): string; load(db: T): void }>;
}): Promise<{ ok: boolean; extensionPath?: string; error?: string }> {
  try {
    const sqliteVec = await params.loadModule();
    const configuredPath = params.extensionPath?.trim();
    const extensionPath = configuredPath || sqliteVec.getLoadablePath();
    params.db.enableLoadExtension(true);
    if (configuredPath) {
      params.db.loadExtension(extensionPath);
    } else {
      sqliteVec.load(params.db);
    }
    return { ok: true, extensionPath };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}
