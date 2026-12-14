/**
 * The contract of an owner's sub-agents: what a delegation asks (`ChildRequest`), what an owner can do about its children
 * (`ChildControls`), the run a set of controls acts for (`ChildOwner`) and what the host lends the spawner (`ChildRunHost`).
 * Types only - the behaviour is `childRunSpawner.ts` (the controls) and `childRunHost.ts` (the host's run machinery).
 */

import type { ChildFlowModel, RunLineage, WriterHandle } from "@seanhogg/builderforce-brain-embedded";
import type { ChildLedger } from "./childLedger";
import type { ChildReport, ChildRuns } from "./childRuns";

/** One delegation, as the spawn tools describe it. */
export interface ChildRequest {
  label: string;
  task: string;
  role: string;
  persona?: { name: string; brief: string };
  asAgent?: { ref: string; name: string };
  ticket?: string;
  /** Facts the owner states it already established — first in the child's hand-off block. */
  context?: string;
  /** Set when the child runs ON an installed local ACP agent (Codex, Gemini CLI, ...) instead of as a BuilderForce clone run. */
  runtime?: ChildRuntime;
  /** The model the Agent Flow plan gives the role this child fills (`agentFlowRuntime/`, brain-embedded); absent ⇒ the owner's pick. */
  flowModel?: ChildFlowModel;
  /** The writer claimed when this spawn was REQUESTED (`ChildControls.claimWriter`), before its approval: `startChild` binds it to the child's key and settles it with the child. */
  writerClaim?: WriterHandle<number>;
  /** This spawn's place among its batch's spawns (`spawnWriterClaims`): a reviewer waits only for the writers ordered before it. */
  batchOrder?: number;
}

/** The installed local ACP agent a child runs on (`LocalAgentOption.id` and its label). */
export interface ChildRuntime {
  agentId: string;
  label: string;
}

export type SpawnResult = { ok: true; handle: string; name: string; label: string } | { ok: false; error: string };

/** What an owner can do about its children. */
export interface ChildControls {
  /** Whether this run may spawn children. */
  readonly canSpawn: boolean;
  /** Start a child. Returns at once; the child works alongside the owner. */
  spawn(req: ChildRequest): SpawnResult;
  /**
   * Claim a writer slot on this owner's flow state NOW (a clone writer is requested, not yet approved or started), so a reviewer of the
   * owner waits for it. `order`: the spawn's place in its batch (a reviewer ordered before it does not wait for it). Pass it back on the
   * `ChildRequest`; settle it (`done`) when the spawn is declined or refused. Absent ⇒ no flow state.
   */
  claimWriter?(order?: number): WriterHandle<number> | undefined;
  /** Where a failure the spawn tool caught is reported (the owner's trace); the tool never skips a catch silently. */
  report?(what: string, error: unknown): void;
  /** Redirect a running child — the text is in front of its next turn. */
  message(handle: string, text: string, from: "owner" | "person"): { ok: true } | { ok: false; error: string };
  /** Stop children by handle (`all` = every live child of this owner). Returns who was stopped. */
  stop(handles: readonly string[] | "all"): string[];
  /** Block until the named (or all live) children settle, or the timeout. */
  wait(handles: readonly string[], timeoutMs: number, signal?: AbortSignal): Promise<{ reports: ChildReport[]; running: string[]; note?: string }>;
  /** The refusal for an owner `run_command` a live child of this owner already owns
   *  (briefed to run, or started) — `duplicateOfLiveChild`; null when none does. `cwd` is the owner's `run_command` cwd. */
  runningCommand(command: string, cwd?: string): string | null;
}

/** The run a set of controls acts for. */
export interface ChildOwner {
  runId?: RunLineage["ownerRunId"];
  /** The owner's run key (its chat id for a top-level run). */
  key: number;
  /** The chat the whole tree lives in. */
  rootChatId: number;
  /** The owner's name, as the chat shows it. */
  name: string;
  /** 0 for a top-level run. */
  depth: number;
}

/** What the host lends the spawner. Every member is the host's own run machinery. */
export interface ChildRunHost {
  registry: ChildRuns;
  /** Start the child as an ordinary run. Resolves when it settles. */
  startChild(key: number, lineage: RunLineage, owner: ChildOwner, req: ChildRequest): Promise<void>;
  stop(key: number): void;
  /** Make sure an owner hears its inbox: start a turn for it if idle, or once its current
   *  run settles. False when this host cannot start one (the native participant).
   *  `cause` "child-report": a sub-agent's report — an owner the person STOPPED is not woken by it (the report stays in
   *  its inbox, read with the person's next turn), until a run of the owner starts again. */
  wake(ownerKey: number, cause?: "child-report"): boolean;
  /** A run of `key` started (the person's turn or a wake the host allowed): a Stop's hold on child-report wakes is lifted. */
  runStarted?(key: number): void;
  /** Show a direction in the chat — who said what, to which child (or, with `to` null,
   *  the person steering the chat's own run). Best-effort. */
  postDirection(rootChatId: number, from: "owner" | "person", fromName: string, to: { ref: string; name: string } | null, text: string): void;
  /** The chat's set of live children changed. */
  changed(rootChatId: number): void;
  /**
   * Run ONE more turn of a settled-but-unfinished child with `text` as its turn (the
   * report-now steer). Resolves when that turn's run settles. Absent ⇒ no extra turn.
   */
  resumeChild?(key: number, text: string): Promise<void>;
  /**
   * Save the data a child collected where its owner can `read_file` it; resolves to that
   * workspace-relative path, or undefined when this host has nowhere to put it.
   */
  saveChildData?(rootChatId: number, handle: string, text: string): Promise<string | undefined>;
  /** The owner run `ownerKey` ended: forget what this host kept for it (the writers its reviewers avoid, the notices told). */
  ownerEnded?(ownerKey: number): void;
  /** A writer claimed for `ownerKey` when its spawn was requested (before approval); see `ChildControls.claimWriter`. */
  claimWriter?(owner: ChildOwner, order?: number): WriterHandle<number>;
  /** The chat `rootChatId` was closed or deleted: release every owner's flow state in its tree now, whether or not its run ended. */
  chatClosed?(rootChatId: number): void;
  /**
   * The chat's native session content was disposed (the editor closed or re-provided it): a SOFT close. Its runs may still be live, so
   * its owners are marked ended and retired through the usual deferral (not while busy, with live children or queued reports); nothing
   * is aborted and no writer wiped under a live reviewer. Only deleting or archiving the chat is the hard `chatClosed`.
   */
  chatDisposed?(rootChatId: number): void;
  /** One of `ownerKey`'s children settled and its report (if any) is queued or the owner woken: a deferred `ownerEnded` may now complete. */
  childSettled?(ownerKey: number): void;
  /** The host is closing: drop everything kept for every owner and stop every pending child start. */
  dispose?(): void;
  /** Every child's brief, commands and outcome — persisted with the parent run when the
   *  host wires a `persist` port (`childRunJournal.ts`). Absent ⇒ an in-memory ledger per host. */
  ledger?: ChildLedger;
}
