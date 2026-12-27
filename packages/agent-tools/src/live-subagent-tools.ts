/**
 * The owner's side of a LIVE delegation — collect, redirect, stop.
 *
 * Where a surface runs its sub-agents beside the run that spawned them (capability
 * `orchestrate.live`: the editor's run host, the durable cloud runner), the owner needs
 * verbs for children it is not blocked on: hear from them when it chooses to wait
 * (`wait_agents`), correct one mid-task (`message_agent`), and cancel (`stop_agent`).
 * ONE definition of each, and of the words an owner and a child read from each other,
 * so a model that delegates in the editor delegates identically in the cloud.
 */

import { defineTool, type ToolDefinition, type ToolResult } from "./tool.js";
import type { Capability, ChildReportLike, LiveChildControls } from "./capabilities.js";

// The two rules that stop an owner paying twice (duplicate commands, trivial briefs).
export * from "./delegation-economy.js";

/** Appended to both spawn tools' description on a surface whose children run live. */
export const LIVE_DELEGATION_NOTE =
  "HERE the child runs IN THE BACKGROUND: the call returns its handle at once and you keep working — plan, code, or start more children — while it does its slice. Its messages appear in the chat under its own name, and its report reaches you on its own when it finishes (call wait_agents only when you cannot go on without it). Redirect it with message_agent; cancel it with stop_agent. Do not edit the files a child is working on while it runs.";

/** Appended to the spawn tools' description on a surface whose children BLOCK the owner (no `orchestrate.live`). */
export const BLOCKING_DELEGATION_NOTE =
  "HERE the call BLOCKS: you wait while the child does its slice, and its report is the call's result. There is no background handle, nothing to wait for or redirect afterwards, so delegate a slice you can afford to wait for. A child cannot delegate further.";

/** The delegation note for what a surface grants: background children where they run live, a blocking call elsewhere. */
export function delegationNote(caps: ReadonlySet<Capability>): string {
  return caps.has("orchestrate.live") ? LIVE_DELEGATION_NOTE : BLOCKING_DELEGATION_NOTE;
}

/**
 * Make a spawn tool's description follow what the surface grants: the tool is written once with
 * {@link LIVE_DELEGATION_NOTE} (what `schema` carries), and `describeFor` swaps in the note that is
 * TRUE for the capability set it is offered under.
 */
export function withDelegationNote(def: ToolDefinition): ToolDefinition {
  return { ...def, describeFor: (caps) => def.schema.function.description.replace(LIVE_DELEGATION_NOTE, delegationNote(caps)) };
}

/**
 * How an owner checks finished code: the type-check, build and tests go to ONE `verify`
 * sub-agent, which the gateway routes to the cheaper models (the verify role is cost-first),
 * while the fixing stays with the coder. ONE wording for every place that tells a coder
 * to verify — the hand-off, the fan-out and the ship gate.
 */
export const VERIFY_DELEGATION_STEP =
  'Hand the checking to ONE verify sub-agent (spawn_agent, role "verify"): brief it with the files changed and how to know the change is done; it runs the narrowest type-check, build and tests on a cheaper model and reports each failure verbatim. ' +
  "Fix what it reports — yourself or with a code sub-agent — and verify again until it passes. " +
  "When the checks are only a few known commands, do not delegate them: run them yourself with run_command background:true. Never run a command a live child was briefed to run — call wait_agents for its result.";

/** The verify step for a run that may not be able to spawn (a child at the depth cap,
 *  a host without delegation): delegate where it can, check itself where it cannot. */
export const VERIFY_STEP =
  `${VERIFY_DELEGATION_STEP} Where you cannot spawn, run the narrowest type-check, build and tests that cover what you touched yourself, and fix whatever fails.`;

/** How an owner resolves what a child's report left — ONE wording for the report itself,
 *  the fan-out and the hand-off. */
export const RESOLVE_OPEN_ISSUES =
  "resolve every open issue the reports name: fix it yourself, send it back with message_agent, or hand it to a code sub-agent";

/** What a parent is told once a fan-out has STARTED (not finished). */
export const LIVE_FANOUT_NEXT =
  `Keep working on anything not delegated. When their reports are in (they arrive on their own, or call wait_agents), ${RESOLVE_OPEN_ISSUES}; fix anything the slices broke between them, then check the combined result. ` +
  `${VERIFY_DELEGATION_STEP} Report per workstream and ticket.`;

/** Said under a child's report when it left work: the owner owns it, and finishes it. */
const OPEN_ISSUES_HEAD = `Open issues — yours before you finish (${RESOLVE_OPEN_ISSUES}; then verify again):`;

/** Said under a child's report that states negatives nobody checked ("X does not exist"). */
export const UNVERIFIED_CLAIMS_HEAD = "Unverified claims — check each with one search before relaying or acting on it:";

/** The owner's verbs, by name — ONE list every surface's catalog and pin guard read. */
export const SUBAGENT_CONTROL_TOOL_NAMES = { wait: "wait_agents", message: "message_agent", stop: "stop_agent" } as const;

/** Why a wait ended before its children did: the person spoke to the owner. A wait
 *  never stands between the person and the run they are talking to. */
export const WAIT_INTERRUPTED_NOTE =
  "The person sent you a message — answer it now. Your sub-agents keep running, and their reports still reach you when they finish.";

/** Longest a single wait may hold the owner — it can always wait again. */
export const MAX_WAIT_SECONDS = 600;
const DEFAULT_WAIT_SECONDS = 300;

/** Direction from an owner, as the child reads it — the convention its brief names. */
export function ownerDirectionText(ownerName: string, text: string): string {
  return `[${ownerName}] ${text.trim()}`;
}

/**
 * Longest child answer carried back to its owner; the chat holds the whole of it. ONE
 * number for every surface. A research child's report IS its deliverable — at the editor's
 * old 4K the owner read reports cut mid-list and spawned more researchers to recover what
 * was lost (VS Code chat #6). The owner's `wait_agents` result is budgeted to hold four.
 */
export const SUBAGENT_REPORT_CHARS = 8_000;

/** A child's answer at the length its owner is handed, marked when it was cut. Applied
 *  once, where each surface builds its `ChildReportLike`. `limit` is lower than
 *  {@link SUBAGENT_REPORT_CHARS} when the report also carries coverage and a data note,
 *  which share the same budget. */
export function clipChildOutput(output: string, limit: number = SUBAGENT_REPORT_CHARS): string {
  const max = Math.max(1_000, Math.min(limit, SUBAGENT_REPORT_CHARS));
  return output.length > max
    ? `${output.slice(0, max)}… [report cut at ${max} of ${output.length} chars — the full text is in the chat]`
    : output;
}

const CHILD_REPORT_HEAD = "[Sub-agent ";

/** Is this owner turn its children's reports ({@link childReportText}) — a wake, not a
 *  person's request? */
export function isChildReportText(text: string | null | undefined): boolean {
  return !!text && text.trimStart().startsWith(CHILD_REPORT_HEAD);
}

/** A child's report as its owner reads it in its inbox. */
export function childReportText(report: ChildReportLike): string {
  const head = `${CHILD_REPORT_HEAD}${report.handle} · ${report.name} — ${report.state}] ${report.label}${report.ticket ? ` (ticket ${report.ticket})` : ""}`;
  const files = report.changedFiles?.length ? `Changed: ${report.changedFiles.join(", ")}` : "";
  const coverage = report.coverage?.length ? `${CHILD_COVERAGE_HEAD}\n${report.coverage.map((c) => `- ${c}`).join("\n")}` : "";
  const data = report.dataFile ? childDataNote(report.dataFile) : "";
  const [issues, claims] = ownerSections(report);
  return [head, report.output, files, coverage, data, issues, claims].filter(Boolean).join("\n\n");
}

/** The open-issues and unverified-claims sections an owner is handed under a report — ONE
 *  rendering for every surface that tells an owner what a child left (`childReportText`,
 *  the on-prem announce). Each is "" when it has nothing to say. */
export function ownerSections(report: Pick<ChildReportLike, "state" | "openIssues" | "unverifiedClaims">): [issues: string, claims: string] {
  const bullets = (items: readonly string[]): string => items.map((i) => `- ${i}`).join("\n");
  const issues = report.openIssues?.length
    ? `${OPEN_ISSUES_HEAD}\n${bullets(report.openIssues)}`
    : report.state === "failed"
      ? `${OPEN_ISSUES_HEAD}\n- the whole slice: it failed — finish it yourself or delegate it again`
      : "";
  const claims = report.unverifiedClaims?.length ? `${UNVERIFIED_CLAIMS_HEAD}\n${bullets(report.unverifiedClaims)}` : "";
  return [issues, claims];
}

/** Characters those sections take beside the report (with their separators) — what a surface
 *  deducts from {@link SUBAGENT_REPORT_CHARS} so the report stays inside ONE budget. */
export function ownerSectionsChars(report: Pick<ChildReportLike, "state" | "openIssues" | "unverifiedClaims">): number {
  return ownerSections(report).reduce((n, s) => n + (s ? s.length + 2 : 0), 0);
}

/** Heads the child's coverage in its report — what it already read, so the owner does not. */
export const CHILD_COVERAGE_HEAD = "Coverage — what this sub-agent read (do not fetch it again):";

/** The line pointing the owner at the data its child collected. */
export function childDataNote(path: string): string {
  return `Collected data: every result its calls returned is saved in ${path} — read_file it (page with offset/limit) instead of re-running those calls.`;
}

const handlesOf = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((h): h is string => typeof h === "string" && h.trim() !== "").map((h) => h.trim()) : [];

const live = (ctx: { caps: { orchestration?: { live?: LiveChildControls } } }): LiveChildControls | null =>
  ctx.caps.orchestration?.live ?? null;

const unavailable = (): ToolResult => ({ data: { ok: false, error: "this surface runs no background sub-agents" } });

export const waitAgentsTool: ToolDefinition = defineTool({
  name: SUBAGENT_CONTROL_TOOL_NAMES.wait,
  description:
    "Wait for your running sub-agents and collect their reports. Use it only when your next step depends on their results (e.g. verifying and committing a fan-out). Pass `agents` to wait for specific handles; omit it to wait for all of yours. Returns the reports that came in and which are still running at the timeout.",
  parameters: {
    type: "object",
    properties: {
      agents: { type: "array", items: { type: "string" }, description: "Handles to wait for, e.g. ['a1','a3']. Omit for all of yours." },
      timeout_seconds: { type: "number", description: `How long to wait (default ${DEFAULT_WAIT_SECONDS}, max ${MAX_WAIT_SECONDS}).` },
    },
  },
  requires: ["orchestrate.live"],
  async execute(args, ctx): Promise<ToolResult> {
    const controls = live(ctx);
    if (!controls) return unavailable();
    const seconds = Math.min(MAX_WAIT_SECONDS, Math.max(1, Number(args.timeout_seconds) || DEFAULT_WAIT_SECONDS));
    const result = await controls.wait(handlesOf(args.agents), seconds * 1000, ctx.signal);
    // Completion timing must not decide the owner's prompt or the order of changed files.
    const reports = result.reports.slice().sort((a, b) => a.handle < b.handle ? -1 : a.handle > b.handle ? 1 : 0);
    const running = result.running.slice().sort();
    const { note } = result;
    const changedFiles = [...new Set(reports.flatMap((r) => r.changedFiles ?? []))];
    return {
      data: {
        ok: true,
        reports,
        running,
        // Read by the ticket backstop (`codeChangesOf`) like any delegation result.
        ...(changedFiles.length ? { changedFiles } : {}),
        ...(note
          ? { note }
          : running.length ? { note: `${running.join(", ")} still running — their reports will reach you when they finish.` } : {}),
      },
    };
  },
});

export const messageAgentTool: ToolDefinition = defineTool({
  name: SUBAGENT_CONTROL_TOOL_NAMES.message,
  description:
    "Redirect one of your running sub-agents mid-task: narrow its scope, correct a wrong assumption, hand it a fact it lacks. It reads the message before its next step. The message is shown in the chat.",
  parameters: {
    type: "object",
    properties: {
      agent: { type: "string", description: "The child's handle, e.g. 'a2'." },
      message: { type: "string", description: "The direction, standalone — it has none of your conversation." },
    },
    required: ["agent", "message"],
  },
  requires: ["orchestrate.live"],
  async execute(args, ctx): Promise<ToolResult> {
    const controls = live(ctx);
    if (!controls) return unavailable();
    const handle = typeof args.agent === "string" ? args.agent.trim() : "";
    const text = typeof args.message === "string" ? args.message.trim() : "";
    if (!handle || !text) return { data: { ok: false, error: "agent and message are required" } };
    const out = await controls.message(handle, text);
    return { data: out as unknown as Record<string, unknown> };
  },
});

export const stopAgentTool: ToolDefinition = defineTool({
  name: SUBAGENT_CONTROL_TOOL_NAMES.stop,
  description:
    "Stop running sub-agents of yours — one or more by handle, or all of them. A stopped child reports what it had done.",
  parameters: {
    type: "object",
    properties: {
      agents: { type: "array", items: { type: "string" }, description: "Handles to stop. Omit to stop ALL of your running children." },
    },
  },
  requires: ["orchestrate.live"],
  async execute(args, ctx): Promise<ToolResult> {
    const controls = live(ctx);
    if (!controls) return unavailable();
    const named = handlesOf(args.agents);
    const stopped = await controls.stop(named.length ? named : "all");
    return { data: { ok: true, stopped } };
  },
});

/** The owner's verbs, for a surface that grants `orchestrate.live`. */
export const SUBAGENT_CONTROL_TOOLS: readonly ToolDefinition[] = [waitAgentsTool, messageAgentTool, stopAgentTool];
