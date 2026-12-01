import type { DatabaseSync } from "node:sqlite";
import { loadSqliteVecExtension as loadExtension } from "@builderforce/agent-tools/node-code-index/sqlite-memory";

export function loadSqliteVecExtension(params: { db: DatabaseSync; extensionPath?: string }) {
  return loadExtension({ ...params, loadModule: () => import("sqlite-vec") });
}
