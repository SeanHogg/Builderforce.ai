/**
 * The extension's side of the staged fix flow: apply, undo, preview and check, with what must hold
 * across them.
 *
 *   - Untrusted workspace: apply, undo and check refuse (the preview just reports nothing).
 *   - The first script run for a root (a codemod or a check) asks the person once per session; all
 *     concurrent first runs share ONE pending question.
 *   - Apply, undo and check of one root share one lock; only ONE check runs per root at a time
 *     (a second is refused, not queued), and it can be cancelled or killed with the session.
 *   - Undo is by `fixId` only: the host recorded what the fix wrote (`knowledgeFixUndo.ts`); the
 *     webview names nothing else. An unknown or already used id is refused.
 *
 * Pure over {@link FixSessionHost}, so the bridge supplies VS Code and tests supply fakes.
 */

import { randomUUID } from "node:crypto";
import type { Finding } from "@seanhogg/builderforce-memory/knowledge";
import { sourcePathOf } from "@builderforce/agent-tools/knowledge";
import { ExportRemovalRefusal } from "@seanhogg/builderforce-code/edit";
import { PathRefusal } from "./knowledgeFixPaths";
import { applyCodemod, applyPlanned, exportNameOf, fixBranchName, isFixableKind, nodeFixPorts, serialized, type FixPorts } from "./knowledgeFixes";
import { execCheck, partnerTestRoots, resolveCheck } from "./knowledgeFixSteps";
import { fixText } from "./knowledgeFixText";
import { undoSnapshot, UndoPartial, type FixSnapshot } from "./knowledgeFixUndo";
import { previewOf, runKnipReport, stillReported } from "./knowledgeKnipReport";
import type { KnowledgeCheckReply, KnowledgeFixPreview, KnowledgeFixResult } from "./knowledgeProtocol";
import { DETAIL_CAP, ShellFailure } from "./knowledgeShell";
import { messageOf } from "../shared/messageOf";

export interface FixSessionHost {
  trusted(): boolean;
  /** The localized refusal for an untrusted workspace. */
  untrustedError(): Error;
  /** Asks the person to allow running the project's scripts for this root (modal). */
  confirmScripts(rootId: string): Promise<boolean>;
  /** The localized refusal for a declined confirmation. */
  declinedError(): Error;
  /** The editor-bound ports of a folder (unsaved buffers, saves) over the node ones. */
  fixPorts(rootPath: string): FixPorts & ReturnType<typeof nodeFixPorts>;
  /** Where a failure nobody else reports (a knip preview) is logged; default `console.warn`. */
  log?(line: string): void;
}

interface Recorded { rootId: string; snapshot: FixSnapshot }

/** Past this many changed paths the tree is not hashed (one git call each): the preview is not cached. */
const MAX_KEYED_CHANGES = 200;

const previewSlot = (rootId: string, findingId: string): string => `${rootId}\0${findingId}`;

/**
 * The state of the work tree a preview was computed on: HEAD, `git status`, and the bytes of every
 * changed path. Null when it cannot be read (or is too large to hash) — such a preview is never cached.
 */
export async function treeKey(ports: Pick<FixPorts, "status" | "headSha" | "hashObjects">): Promise<string | null> {
  if (!ports.headSha || !ports.hashObjects) return null;
  const [head, status] = await Promise.all([ports.headSha(), ports.status()]);
  if (!head || !status || status.length > MAX_KEYED_CHANGES) return null;
  const blobs = status.length > 0 ? await ports.hashObjects(status.map((e) => e.path)) : {};
  return JSON.stringify([head, status, blobs]);
}

/** A refused path or export in the person's words; anything else is passed on as it is. */
function worded(error: unknown): unknown {
  if (error instanceof ExportRemovalRefusal) {
    const name = error.exportName;
    return new Error(error.code === "not-found" ? fixText.exportNotFound(name) : error.code === "unsupported" ? fixText.exportUnsupported(name) : fixText.exportUnparsed(name));
  }
  if (!(error instanceof PathRefusal)) return error;
  return new Error(error.code === "outside" ? fixText.outsideFolder(error.path) : error.code === "link" ? fixText.throughLink(error.path) : fixText.isLink(error.path));
}

/** The finding's files, root-relative. */
const filesOf = (rootId: string, finding: Finding): string[] => finding.nodes.flatMap((ref) => { const p = sourcePathOf(ref, rootId); return p ? [p] : []; });

export class KnowledgeFixSession {
  private readonly records = new Map<string, Recorded>();
  private readonly confirmed = new Set<string>();
  /** One question per root at a time: concurrent first runs await the same answer. */
  private readonly asking = new Map<string, Promise<void>>();
  private readonly checking = new Map<string, AbortController>();
  /** `rootId\0findingId` → the preview and the {@link treeKey} it was computed on. */
  private readonly previews = new Map<string, { tree: string; preview: KnowledgeFixPreview }>();

  constructor(private readonly host: FixSessionHost) {}

  private gate(): void {
    if (!this.host.trusted()) throw this.host.untrustedError();
  }

  private allowScripts(rootId: string): Promise<void> {
    if (this.confirmed.has(rootId)) return Promise.resolve();
    let pending = this.asking.get(rootId);
    if (!pending) {
      pending = (async () => {
        if (!(await this.host.confirmScripts(rootId))) throw this.host.declinedError();
        this.confirmed.add(rootId);
      })().finally(() => { this.asking.delete(rootId); });
      this.asking.set(rootId, pending);
    }
    return pending;
  }

  async apply(rootId: string, rootPath: string, finding: Finding): Promise<KnowledgeFixResult> {
    this.gate();
    await this.allowScripts(rootId);
    this.forgetPreviews(rootId);
    return applyCodemod(this.host.fixPorts(rootPath), rootId, finding, this.recorder(rootId)).catch((error: unknown) => { throw worded(error); });
  }

  /**
   * Organize by domain: runs `moves` (git moves and the import rewrites) over exactly the `wanted` paths, under the
   * same trust gate, clean-tree guard, fix branch and undo record as a codemod. It runs no project script, so it asks nothing.
   */
  async applyMoves(rootId: string, rootPath: string, folder: string, wanted: ReadonlySet<string>, moves: (ports: FixPorts) => Promise<void>): Promise<KnowledgeFixResult> {
    this.gate();
    this.forgetPreviews(rootId);
    const branch = fixBranchName({ id: `domains:${folder}`, kind: "organize-domains" }, wanted, new Date());
    return applyPlanned(this.host.fixPorts(rootPath), rootId, wanted, branch, moves, this.recorder(rootId)).catch((error: unknown) => { throw worded(error); });
  }

  /** Stores a fix's snapshot and returns the id undo takes. */
  private recorder(rootId: string): (snapshot: FixSnapshot) => string {
    return (snapshot) => {
      const fixId = randomUUID();
      this.records.set(fixId, { rootId, snapshot });
      return fixId;
    };
  }

  /** Reverts a recorded fix. An id is spent when the undo succeeds; a refused undo (diverged files) can be retried after the person sorts it out. */
  async undo(rootId: string, rootPath: string, fixId: string | undefined): Promise<void> {
    this.gate();
    const record = fixId === undefined ? undefined : this.records.get(fixId);
    if (!record || record.rootId !== rootId) throw new Error(fixText.unknownFix());
    await serialized(rootId, async () => {
      if (this.records.get(fixId!) !== record) throw new Error(fixText.unknownFix());
      // Whatever the undo manages to revert, the previews were computed on the tree before it.
      this.forgetPreviews(rootId);
      try {
        await undoSnapshot(this.host.fixPorts(rootPath), record.snapshot);
      } catch (error) {
        // The files are back; only the branch switch failed. The id is spent either way.
        if (error instanceof UndoPartial) this.records.delete(fixId!);
        throw worded(error);
      }
      this.records.delete(fixId!);
    });
  }

  /**
   * What the fix would remove, from knip's own report. Reported only when the person has already
   * allowed scripts for the root (a preview must not raise a modal on its own); otherwise null and
   * the view lists the finding's files.
   *
   * Cached per root and finding AGAINST THE TREE it was computed on ({@link treeKey}): any edit,
   * apply or undo moves the key, so a stale removal list is never shown. A tree that cannot be
   * keyed is never cached. A knip failure is logged and answers null (the view lists the files).
   */
  async preview(rootId: string, rootPath: string, finding: Finding): Promise<KnowledgeFixPreview | null> {
    if (!this.host.trusted() || !this.confirmed.has(rootId)) return null;
    const slot = previewSlot(rootId, finding.id);
    const tree = await treeKey(this.host.fixPorts(rootPath)).catch(() => null);
    const cached = this.previews.get(slot);
    if (tree !== null && cached?.tree === tree) return cached.preview;
    try {
      const report = await runKnipReport(rootPath);
      const preview = { files: previewOf(report, finding.kind, filesOf(rootId, finding), exportNameOf(finding)) };
      if (tree !== null) this.previews.set(slot, { tree, preview });
      else this.previews.delete(slot);
      return preview;
    } catch (error) {
      this.previews.delete(slot);
      (this.host.log ?? console.warn)(`[knowledge fix] knip preview failed for ${rootPath}: ${messageOf(error)}`);
      return null;
    }
  }

  /** Drops every cached preview of a root (its tree just moved under them). */
  private forgetPreviews(rootId: string): void {
    for (const slot of [...this.previews.keys()]) if (slot.startsWith(`${rootId}\0`)) this.previews.delete(slot);
  }

  /** Runs one check. A second check for the same root while one is running or waiting is refused. */
  async check(rootId: string, rootPath: string, check: string, finding?: Finding, partnerTests?: readonly string[]): Promise<KnowledgeCheckReply> {
    this.gate();
    if (this.checking.has(rootId)) throw new Error(fixText.checkRunning());
    const control = new AbortController();
    this.checking.set(rootId, control);
    try {
      if (check === "rescan") return await this.rescan(rootId, rootPath, finding, control.signal);
      const partnerRoots = check === "tests" && partnerTests?.length ? await partnerTestRoots(rootPath, partnerTests) : [];
      const commands = (await Promise.all([rootPath, ...partnerRoots].map(async (cwd) => ({
        cwd, command: await resolveCheck(cwd, check),
      })))).filter((entry): entry is { cwd: string; command: string } => entry.command !== undefined);
      if (commands.length === 0) return { status: "skipped" };
      await this.allowScripts(rootId);
      return await serialized(rootId, async () => {
        const failures: string[] = [];
        for (const { cwd, command } of commands) {
          const result = await execCheck(cwd, command, control.signal);
          if (result.status === "fail") failures.push(result.detail ?? "");
          if (control.signal.aborted) break;
        }
        return failures.length ? { status: "fail", detail: failures.join("\n").slice(-DETAIL_CAP) } : { status: "pass" };
      });
    } finally {
      this.checking.delete(rootId);
    }
  }

  /** The re-scan: knip's report again, over the changed tree; passes when the finding's files are no longer in it. Kinds without a codemod have nothing to re-scan. */
  private async rescan(rootId: string, rootPath: string, finding: Finding | undefined, signal: AbortSignal): Promise<KnowledgeCheckReply> {
    if (!finding || !isFixableKind(finding.kind)) return { status: "skipped" };
    await this.allowScripts(rootId);
    return serialized(rootId, async () => {
      try {
        const left = stillReported(await runKnipReport(rootPath, signal), finding.kind, filesOf(rootId, finding), exportNameOf(finding));
        return left.length === 0 ? { status: "pass" } : { status: "fail", detail: fixText.rescanStill(left.join(", ")).slice(0, DETAIL_CAP) };
      } catch (error) {
        const why = error instanceof ShellFailure ? `${error.message}${error.output ? `\n${error.output}` : ""}` : messageOf(error);
        return { status: "fail", detail: why.slice(-DETAIL_CAP) };
      }
    });
  }

  /** Stops the running check of a root (and its whole process tree). */
  cancel(rootId: string): void {
    this.checking.get(rootId)?.abort();
  }

  dispose(): void {
    for (const control of this.checking.values()) control.abort();
    this.checking.clear();
  }
}
