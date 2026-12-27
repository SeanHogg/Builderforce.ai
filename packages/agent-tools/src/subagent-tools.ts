/**
 * Delegation — the tool an agent uses to hand a self-contained slice of its task to
 * a child run and get back one answer instead of a hundred turns of searching.
 *
 * Its own module rather than `core-tools.ts` for the same reason skill authoring is:
 * it is a different concern (a run commissioning another run, not a run doing its
 * task) and a surface advertises it separately — only where the provider actually
 * backs `orchestrate`.
 *
 * ONE shape on every surface — the editor's run host and every cloud surface alike: a
 * child is a CLONE of the run that spawned it — the same tools, the same execution, one
 * level down — doing the slice it was handed. The call returns its handle at once, the
 * parent keeps working, and `live-subagent-tools.ts` gives it the verbs to wait for,
 * redirect and stop it.
 */

import { trivialDelegationRefusal } from "./delegation-economy.js";
import { defineTool, type ToolDefinition, type ToolResult } from "./tool.js";
import type { SubagentResult } from "./capabilities.js";
import { MISSING_ROLE_ERROR, MODEL_ROLES, MODEL_ROLE_DESCRIPTIONS, requiredDelegationRole, type ModelRole } from "./modelRoles.js";
import { LIVE_DELEGATION_NOTE, LIVE_FANOUT_NEXT, SUBAGENT_CONTROL_TOOLS, withDelegationNote } from "./live-subagent-tools.js";

const ROLE_ENUM_DESCRIPTION = MODEL_ROLES
  .map((role) => `${role} — ${MODEL_ROLE_DESCRIPTIONS[role]}`)
  .join(" · ");

/** What a child starts from and what it hands back — ONE wording for both spawn tools. */
const HANDOFF_NOTE =
  "The child does not see this conversation. Put the job in `task` and every fact you already established (counts, conclusions, what you ruled out, pages or files already read) in `context` — the child starts from it instead of re-deriving it; where the host keeps your run record it also appends the files, windows and data calls you already made. " +
  "Its report carries its coverage (what it read, with offsets) and, where the host keeps them, the path of a file holding the data it collected — read that file instead of fetching the same pages again.";

/** The budget of the hand-off block a child's brief carries. */
export const HANDOFF_CHARS = 2_000;

/** The heading of that block — the child reads everything under it as settled. */
export const HANDOFF_HEAD = "Already established by your owner — do not re-derive:";

/**
 * The "already established" block appended to a child's brief: the owner's own `context`
 * FIRST (what it states explicitly outranks what was inferred from its record), then one
 * line per call the owner already made, within {@link HANDOFF_CHARS}. Empty when there is
 * nothing to hand over. ONE builder for the editor's children and the cloud's.
 */
export function ownerHandoffBlock(
  input: { context?: string; established?: readonly string[] },
  maxChars: number = HANDOFF_CHARS,
): string {
  const context = (input.context ?? "").trim();
  const established = (input.established ?? []).map((l) => l.trim()).filter(Boolean);
  if (!context && established.length === 0) return "";
  const lines: string[] = [HANDOFF_HEAD];
  let used = HANDOFF_HEAD.length;
  if (context) {
    const room = Math.max(0, maxChars - used - 1);
    const clipped = context.length > room ? `${context.slice(0, Math.max(0, room - 1))}…` : context;
    lines.push(clipped);
    used += clipped.length + 1;
  }
  if (established.length) {
    const head = "Your owner already made these calls; their conclusions are stated above. Re-read only what you need verbatim:";
    if (used + head.length + 1 < maxChars) {
      lines.push(head);
      used += head.length + 1;
      let shown = 0;
      for (const line of established) {
        const row = `- ${line}`;
        const rest = established.length - shown - 1;
        const tail = rest > 0 ? `- … and ${rest} more` : "";
        if (used + row.length + 1 + (rest > 0 ? tail.length + 1 : 0) > maxChars) break;
        lines.push(row);
        used += row.length + 1;
        shown += 1;
      }
      if (shown < established.length) lines.push(`- … and ${established.length - shown} more`);
    }
  }
  return lines.join("\n");
}

/** A child's brief with its hand-off block after the task. */
export function briefWithHandoff(task: string, block: string): string {
  return block ? `${task}\n\n${block}` : task;
}

const CONTEXT_PARAM = {
  type: "string",
  description:
    "Facts you have ALREADY established that the child must not re-derive — counts, conclusions, what you ruled out, which pages/files/windows you already read and what they held. Shown to the child first under 'Already established by your owner'.",
} as const;

export const spawnAgentTool: ToolDefinition = withDelegationNote(defineTool({
  name: "spawn_agent",
  description:
    "Delegate a self-contained sub-task to a child agent that works in its OWN context and reports back when it is done. Use it when finding something out would take many turns you do not want to carry — locating where a behaviour lives across an unfamiliar tree, checking whether a pattern is used anywhere else, summarising a large file you only need one fact from. " + HANDOFF_NOTE + " Name its `role` — it decides which model does the work. Do NOT delegate work you can do in a turn or two. The child is a clone of you: it holds every tool you hold and carries its slice out end to end — investigating, editing, running commands, recording the work. You remain accountable for what ships, so check what it reports. " + LIVE_DELEGATION_NOTE,
  parameters: {
    type: "object",
    properties: {
      label: {
        type: "string",
        description: "A few words naming the delegation, e.g. 'locate the auth middleware'. Shown on the run timeline.",
      },
      task: {
        type: "string",
        description:
          "The child's job: what to find out or do, where to look, and exactly what to report back. Facts you already established go in `context`.",
      },
      context: CONTEXT_PARAM,
      role: {
        type: "string",
        enum: [...MODEL_ROLES],
        description:
          `REQUIRED. What kind of work the child's turns are — the surface routes them to a model suited to it, and the child keeps that model for its whole life. ${ROLE_ENUM_DESCRIPTION}`,
      },
      as_agent: {
        type: "string",
        description:
          "Run the child AS one of the workspace's agents — its id or name (e.g. 'Ada'). The child adopts that agent's role, bio, skills and personality so the delegated slice is done in that agent's voice and expertise. Prefer an agent already in this chat (builtin_chats_list_agents) or from builtin_cloud_agents_list_mine. Optional: when no teammate's role fits the slice, omit it and the child runs as a plain sub-agent.",
      },
    },
    required: ["label", "task", "role"],
  },
  requires: ["orchestrate"],
  async execute(args, ctx): Promise<ToolResult> {
    const r = await executeSpawnAgent(args, stream => ctx.caps.orchestration!.spawn(spawnRequest(stream)));
    return { data: r as unknown as Record<string, unknown>, ...(r.ok ? {} : { isError: true }) };
  },
}));

// ── Several children, side by side ──────────────────────────────────────────────
//
// `spawn_agents` starts up to MAX_WORKSTREAMS children in ONE call — what a planner's
// hand-off fans its tasks out to. The schema, the parsing and the conflict policy are
// here, once; each surface supplies only how a child STARTS (the editor as a run in its
// own process, the cloud as a durable execution through `orchestrate`). Every child is a
// clone of the parent, exactly as with `spawn_agent` — side by side is a schedule, not a
// restriction. Keeping the slices apart is the PLANNER's job (`planHandoff.ts` runs side
// by side only tasks whose paths do not overlap).

/** Children one call may start. Enough for a PRD's independent slices; few enough that
 *  their approval prompts and model calls stay readable and inside provider rate limits. */
export const MAX_WORKSTREAMS = 4;

/** The answer budget the children SHARE: the whole result must fit the parent's
 *  per-result window, so each child's answer is capped at its share of this. */
export const FANOUT_OUTPUT_CHARS = 4800;

export const SPAWN_AGENTS_TOOL = "spawn_agents";

/** One parsed workstream. */
export interface Workstream {
  label: string;
  task: string;
  ticket?: string;
  role: ModelRole;
  /** Facts the owner already established for this child (`ownerHandoffBlock`). */
  context?: string;
  asAgent: string;
}

/** Timeline label for a requested child, including a refused brief. */
export function delegationLabel(args: Record<string, unknown>): string {
  return (typeof args.label === "string" && args.label.trim()) ||
    (typeof args.task === "string" ? args.task.trim().slice(0, 60) : "");
}

function parseStream(w: Record<string, unknown>, index?: number): Workstream | string {
  const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
  const task = str(w.task);
  if (!task) return index === undefined ? "task is required — the child sees none of your conversation"
    : `workstream ${index + 1} has no task — each child sees none of your conversation`;
  const role = requiredDelegationRole(w.role);
  if (!role) return index === undefined ? MISSING_ROLE_ERROR : `workstream ${index + 1}: ${MISSING_ROLE_ERROR}`;
  const ticket = index === undefined ? "" : str(w.ticket);
  const context = str(w.context);
  return { label: delegationLabel(w), task, role, asAgent: str(w.as_agent),
    ...(ticket ? { ticket } : {}), ...(context ? { context } : {}) };
}

function spawnRequest(w: Workstream) {
  return {
    label: w.label, role: w.role,
    task: briefWithHandoff(w.task, ownerHandoffBlock({ ...(w.context ? { context: w.context } : {}) })),
    ...(w.ticket ? { ticket: w.ticket } : {}),
    ...(w.asAgent ? { asAgent: w.asAgent } : {}),
  };
}

/** The single-child entry uses the same brief validation on every host. */
export async function executeSpawnAgent(args: Record<string, unknown>, start: (stream: Workstream) => Promise<SubagentResult>): Promise<SubagentResult> {
  const stream = parseStream(args);
  if (typeof stream === "string") return { ok: false, error: stream };
  const reason = trivialDelegationRefusal(stream.task);
  return reason ? { ok: false, error: reason } : start(stream);
}

/** Validate the workstreams. A string is the corrective the parent's model is handed. */
export function parseWorkstreams(raw: unknown): Workstream[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return "workstreams is required — one entry per independent slice";
  if (raw.length > MAX_WORKSTREAMS) {
    return `at most ${MAX_WORKSTREAMS} workstreams per call — run the rest in a second call once these are back`;
  }
  const out: Workstream[] = [];
  for (const [i, item] of raw.entries()) {
    const stream = parseStream(item ?? {}, i);
    if (typeof stream === "string") return stream;
    out.push(stream);
  }
  return out;
}

type StartWorkstream = () => SubagentResult | Promise<SubagentResult>;

/** One batch policy. Hosts resolve their own identities and supply only a deferred start.
 * Validate the entire batch before any child can touch its workspace. */
export async function executeWorkstreams(raw: unknown, host: {
  live: boolean;
  serial?: boolean;
  signal?: AbortSignal;
  prepare(stream: Workstream, outputChars: number): Promise<StartWorkstream | string>;
}): Promise<ToolResult> {
  const parsed = parseWorkstreams(raw);
  if (typeof parsed === "string") return { data: { ok: false, error: parsed } };
  const refusal = (w: Workstream, reason: string) => ({ data: { ok: false, error: `workstream '${w.label}': ${reason}` } });
  for (const stream of parsed) {
    const reason = trivialDelegationRefusal(stream.task);
    if (reason) return refusal(stream, reason);
  }
  host.signal?.throwIfAborted();
  const outputChars = Math.floor(FANOUT_OUTPUT_CHARS / parsed.length);
  const prepared = await Promise.all(parsed.map(w => host.prepare(w, outputChars)));
  const starts: StartWorkstream[] = [];
  for (const [index, start] of prepared.entries()) {
    const stream = parsed[index]!;
    if (typeof start === "string") return refusal(stream, start);
    starts.push(async () => {
      host.signal?.throwIfAborted();
      return { label: stream.label, ...(stream.ticket ? { ticket: stream.ticket } : {}), ...await start() };
    });
  }
  const results: SubagentResult[] = [];
  if (host.serial) {
    for (const start of starts) results.push(await start());
  } else {
    results.push(...await Promise.all(starts.map(start => start())));
  }
  const ok = results.every(r => r.ok);
  return { data: host.live
    ? { ok, running: results.some(r => r.ok), agents: results, next: LIVE_FANOUT_NEXT }
    : { ok, workstreams: results, next: "Review each report, resolve open issues, then check the combined result. Report per workstream and ticket." } };
}

export const spawnAgentsTool: ToolDefinition = withDelegationNote(defineTool({
  name: SPAWN_AGENTS_TOOL,
  description:
    `Run SEVERAL independent workstreams in one call — up to ${MAX_WORKSTREAMS} child agents, each in its own context, each reporting back to the chat. ` +
    "Use one spawn_agents call for independent tasks such as file summaries or changes in disjoint packages. For one child per named file, pass the supplied path directly and let that child locate and read it. Avoid duplicating its lookup in the parent. " +
    "Each child is a clone of you with every tool you hold, and carries its slice out end to end. Give slices that do not touch the same files, so they do not overwrite each other; once their reports are in, check the combined result and report per workstream. " +
    "File one ticket per workstream first and pass its id as `ticket`. Every `task` must stand alone: what to change, where, and how to know it is done; name each workstream's `role`. " +
    HANDOFF_NOTE + " " +
    LIVE_DELEGATION_NOTE,
  parameters: {
    type: "object",
    properties: {
      workstreams: {
        type: "array",
        minItems: 1,
        maxItems: MAX_WORKSTREAMS,
        description: "One entry per independent slice of the work.",
        items: {
          type: "object",
          properties: {
            label: { type: "string", description: "A few words naming the workstream, e.g. 'W8: company → project'." },
            task: { type: "string", description: "The child's complete, standalone brief." },
            context: CONTEXT_PARAM,
            ticket: { type: "string", description: "The ticket this workstream delivers, echoed in the result." },
            role: { type: "string", enum: [...MODEL_ROLES], description: `REQUIRED. What kind of work this child does — it routes the child's model. ${ROLE_ENUM_DESCRIPTION}` },
            as_agent: { type: "string", description: "Run this workstream AS one of the workspace's agents (its name or id). Optional: omit it when no teammate's role fits, and the child runs as a plain sub-agent." },
          },
          required: ["label", "task", "role"],
        },
      },
    },
    required: ["workstreams"],
  },
  requires: ["orchestrate.fanout"],
  execute(args, ctx) {
    const host = ctx.caps.orchestration!;
    return executeWorkstreams(args.workstreams, {
      live: ctx.caps.capabilities.has("orchestrate.live"),
      serial: host.serialWorkstreams,
      signal: ctx.signal,
      prepare: async (w, outputChars) => () => host.spawn({ ...spawnRequest(w), outputChars }),
    });
  },
}));

/** The delegation tools, for a surface that backs `orchestrate`. The owner's verbs
 *  require `orchestrate.live`, so they are offered only where children run live. */
export const SUBAGENT_TOOLS: readonly ToolDefinition[] = [spawnAgentTool, spawnAgentsTool, ...SUBAGENT_CONTROL_TOOLS];
