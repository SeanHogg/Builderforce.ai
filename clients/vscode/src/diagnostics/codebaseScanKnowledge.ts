/** Compose the scan from the same local knowledge plan, fact store, and filesystem view as the editor indexer. */
import type * as vscode from "vscode";
import { sqliteFactStore } from "@builderforce/agent-tools/node-knowledge-store";
import type { PlanDetail } from "@seanhogg/builderforce-memory/knowledge";
import { folderKnowledge } from "../knowledge/folderKnowledge";
import { assertHostMemoryResampled } from "../knowledge/hostMemoryLow";
import { rootForPath } from "../knowledge/knowledgeRoots";
import { reviewRoot, workspaceFolders } from "../knowledge/knowledgeService";
import { hostLog } from "../host/hostLog";

export interface ScanFactSummary {
  indexedFiles: number;
  findings?: number;
}

export interface ScanOverviewCache {
  read(digest: string): string | undefined;
  write(digest: string, overview: string): void;
}

export interface ScanKnowledge {
  plan: PlanDetail;
  facts?: ScanFactSummary;
  overview: ScanOverviewCache;
}

export async function loadScanKnowledge(secrets: vscode.SecretStorage, rootPath: string): Promise<ScanKnowledge> {
  const root = rootForPath(rootPath, workspaceFolders()) ?? rootForPath(rootPath, [{ path: rootPath }]);
  if (!root) throw new Error("workspace_scan_root_unavailable");
  // The plan walk hashes the whole tree in this heap: it asks the host heap gate like every other heavy step, with the one GC resample
  // so a transient reading does not fail the scan. A refusal throws HostMemoryLow into the scan's ONE failure path
  // (`runWorkspaceScan` reports it through `ports.error`).
  await assertHostMemoryResampled("scan.plan");
  const plan = await reviewRoot(secrets, root).backgroundPlan();
  const { persistence } = folderKnowledge(root.folderPath);
  const store = sqliteFactStore(persistence, root.rootId);
  const metaKey = `workspace-overview:v1:${root.rootId}`;
  let facts: ScanFactSummary | undefined;
  try {
    const manifest = await store.readManifest();
    const indexedFiles = plan.files.reduce((count, file) => count + Number(manifest.files.get(file.path)?.contentHash === file.hash), 0);
    if (indexedFiles > 0) {
      facts = { indexedFiles };
      // Graph-wide rules can depend on any file. Include derived rows only for a coherent generation
      // whose indexed files agree with this plan; a warm index may still be processing edits.
      const expected = plan.files.filter((file) => !file.asset).length;
      if (indexedFiles === expected && indexedFiles === manifest.files.size) {
        const rows = await store.derivedRows();
        const version = await store.readVersion();
        if (version.epoch === manifest.epoch && version.generation === manifest.generation) {
          facts.findings = [...rows.values()].reduce((count, row) => count + row.findings.length, 0);
        }
      }
    }
  } catch (error) {
    hostLog(`[codebase-scan] fact summary unavailable: ${String(error)}`);
  }

  return {
    plan,
    ...(facts ? { facts } : {}),
    overview: {
      read(digest) {
        const value = persistence.getMeta(metaKey);
        if (!value) return undefined;
        // Keep one entry per root. The digest prefix excludes a stale model answer without parsing model output.
        const prefix = `${digest}\n`;
        return value.startsWith(prefix) ? value.slice(prefix.length) : undefined;
      },
      write(digest, overview) {
        persistence.setMeta(metaKey, `${digest}\n${overview}`);
      },
    },
  };
}
