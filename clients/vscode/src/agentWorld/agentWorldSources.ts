import type { SessionUpdate, ToolKind } from "@agentclientprotocol/sdk";
import { mapChildAgents, type ProtocolBody } from "@builderforce/agent-world";
import { clipText } from "@builderforce/spend-contract";
import type { LauncherReport } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { FINISHED } from "../acp/acpTurnMapping";
import { writtenPathOf } from "../agents/acpRunMapping";
import type { BrainRunHost } from "../brain/brainRunHostContract";
import type { RunHostMessage, RunSink } from "../brain/brainRunHostProtocol";
import { observeToolCallPrompts, type ToolCallPromptEvent } from "../chat/toolCallPromptEvents";
import type { ChildView } from "../child/childRuns";
import { AGENT_WORLD_REPORT_SUBJECT } from "../composerCommands/launcherAgents/worldReport";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { NATIVE_AGENT_ID, createAgentWorldHub, namedAgentId, runAgentId, type AgentWorldHub } from "./agentWorldHub";

/**
 * Every source of agent activity, as DATA: a label, a `map(input) => ProtocolBody[]` and (when the source is pulled, not
 * pushed) a `subscribe`. `wire` is the ONE place that feeds a map's bodies to the hub and reports one that throws. The pure
 * mappers below are what each source means: the run host's relay (a chat run and its sub-agents), a local ACP agent's session
 * updates, the native approval modal, and a launched workforce's page reports (mapped there by agent-world's own
 * `mapWorkforceEvent`, so the hub's log and the page's store never disagree).
 */

interface Source<In> {
  label: string;
  map(input: In): ProtocolBody[];
  subscribe?(push: (input: In) => void): () => void;
}

function wire<In>(hub: AgentWorldHub, log: (line: string) => void, source: Source<In>): { push(input: In): void; off(): void } {
  const push = (input: In): void => {
    try {
      hub.emit(source.map(input));
    } catch (error) {
      const kind = source.map === mapWorldReport ? undefined : (input as { type?: unknown } | null)?.type;
      log(`[agent world] a ${source.label}${typeof kind === "string" ? ` (${kind})` : ""} could not be mapped: ${messageOf(error)}`);
    }
  };
  return { push, off: source.subscribe?.(push) ?? (() => undefined) };
}

// ── Run host: `run.sync` (running / paused / said), `run.tool` (one finished call), `run.settled|failed`, `run.children` ────────

/** What the source remembers of one run between messages. */
export interface RunTrack {
  phase: "thinking" | "executing";
  running: boolean;
  asked: boolean;
  /** Held by a Pause (`snapshot.paused`); absent while not. */
  paused?: true;
}

export interface RunHostMapping {
  bodies: ProtocolBody[];
  /** The run's track after this message; undefined when the run ended (forget it). */
  track: RunTrack | undefined;
  /** The agent the run belonged to, when this message ended it (its claim is released). */
  ended?: string;
}

const joinOf = (runKey: number, agentRef: string | null | undefined): ProtocolBody =>
  ({ type: "agent.joined", agentId: runAgentId(runKey), role: runKey > 0 ? "chat" : "child", source: runKey > 0 ? "chat" : "child", ...(agentRef === undefined ? {} : { agentRef }) });

/** The last assistant words an `appended` delta carries (a message's content is text for a plain reply). */
function lastAssistantText(appended: readonly unknown[]): string | undefined {
  for (let i = appended.length - 1; i >= 0; i -= 1) {
    const message = appended[i] as { role?: unknown; content?: unknown } | undefined;
    if (message?.role === "assistant" && typeof message.content === "string" && message.content.trim() !== "") return message.content;
  }
  return undefined;
}

/** Pure: what one relay message means, given the run's track (`undefined` for a run not seen yet), the agents a richer source reports and whom the run works as. */
export function mapRunHostMessage(message: RunHostMessage, previous: RunTrack | undefined, claimed: ReadonlySet<string>, agentRef?: string | null): RunHostMapping {
  switch (message.type) {
    case "run.sync": {
      const key = message.chatId;
      const agentId = runAgentId(key);
      const bodies: ProtocolBody[] = previous ? [] : [joinOf(key, agentRef)];
      const { running, pendingConfirm } = message.snapshot;
      let phase = previous?.phase ?? "thinking";
      if (running && !previous?.running) {
        phase = "thinking";
        bodies.push({ type: "agent.status", agentId, state: "thinking", newRun: true });
      } else if (running && message.text !== "" && phase === "executing") {
        // New reply text after a tool: the model is thinking again.
        phase = "thinking";
        bodies.push({ type: "agent.status", agentId, state: "thinking" });
      }
      const asked = pendingConfirm !== null && pendingConfirm !== undefined;
      if (asked && !previous?.asked) {
        bodies.push({ type: "agent.waiting", agentId, askId: `${agentId}:confirm`, kind: "approval", question: clipText(pendingConfirm.name), options: [], tool: pendingConfirm.name });
      } else if (!asked && previous?.asked) {
        bodies.push({ type: "agent.answered", askId: `${agentId}:confirm` });
      }
      const said = lastAssistantText(message.snapshot.appended);
      if (said !== undefined) bodies.push({ type: "agent.said", agentId, text: said });
      // A Pause holds the run at a step boundary, a Resume lets it go on: the figure stands still and its plate reads "Paused".
      const paused = message.snapshot.paused === true;
      if (paused !== (previous?.paused === true)) bodies.push({ type: "agent.status", agentId, paused });
      return { bodies, track: { phase, running, asked, ...(paused ? { paused: true as const } : {}) } };
    }
    case "run.tool": {
      const key = message.chatId;
      const agentId = runAgentId(key);
      // A local ACP agent's own updates report its tools (with line ranges): its relay echo adds nothing.
      if (claimed.has(agentId)) return { bodies: [], track: previous };
      const bodies: ProtocolBody[] = previous ? [] : [joinOf(key, agentRef)];
      // A tool frame for a run not seen (mounted mid-run, or the chat's next run after a settle) is that run's first activity.
      if (!previous) bodies.push({ type: "agent.status", agentId, state: "executing", newRun: true });
      else if (previous.phase !== "executing") bodies.push({ type: "agent.status", agentId, state: "executing" });
      bodies.push({ type: "agent.tool", agentId, tool: message.name, phase: "end", ok: message.ok, mutating: message.mutating, ...(message.label ? { label: message.label } : {}), ...(message.path ? { path: message.path } : {}) });
      if (message.mutating && message.ok && message.path?.trim()) bodies.push({ type: "file.changed", agentId, path: message.path, tool: message.name, change: "edit" });
      return { bodies, track: { phase: "executing", running: previous?.running ?? true, asked: previous?.asked ?? false } };
    }
    case "run.settled":
    case "run.failed": {
      if (!previous) return { bodies: [], track: undefined };
      const agentId = runAgentId(message.chatId);
      const failed = message.type === "run.failed";
      return {
        bodies: [{ type: "agent.status", agentId, state: failed ? "failed" : "idle", settled: true, ...(failed ? { output: clipText(message.error) } : {}) }, ...(previous.asked ? [{ type: "agent.answered" as const, askId: `${agentId}:confirm` }] : [])],
        track: undefined,
        ended: agentId,
      };
    }
    default:
      return { bodies: [], track: previous };
  }
}

/** Pure: the events for a chat's new child list (the whole list each time), given the child agents already known in that chat. */
export function mapChildList(children: readonly ChildView[], known: ReadonlySet<string>): { bodies: ProtocolBody[]; ids: Set<string> } {
  // The ONE child mapping (agent-world's `mapChildAgents`, the web's too), keyed by this host's run keys.
  return mapChildAgents(children.map((child) => ({ agentId: runAgentId(child.key), parentId: runAgentId(child.ownerKey), name: child.name, label: child.label, ...(child.role ? { role: child.role } : {}) })), known);
}

/** The run source's map, holding each run's track and each chat's known children. A message that names no run says nothing. */
function runMap(hub: AgentWorldHub, agentRefOf: BrainRunHost["agentRefOf"]): (message: RunHostMessage) => ProtocolBody[] {
  const tracks = new Map<number, RunTrack>();
  const children = new Map<number, Set<string>>();
  return (message) => {
    if (message.type === "run.children") {
      const { bodies, ids } = mapChildList(message.children, children.get(message.chatId) ?? new Set());
      if (ids.size === 0) children.delete(message.chatId);
      else children.set(message.chatId, ids);
      return bodies;
    }
    if (!("chatId" in message) || typeof message.chatId !== "number") return [];
    const track = tracks.get(message.chatId);
    const result = mapRunHostMessage(message, track, hub.claims, track || !agentRefOf ? undefined : agentRefOf(message.chatId) ?? null);
    if (result.track) tracks.set(message.chatId, result.track);
    else tracks.delete(message.chatId);
    if (result.ended) hub.claims.delete(result.ended);
    return result.bodies;
  };
}

// ── Local ACP agents: a tool call starts when announced and ends when it finishes; thinking and a plan move the status ────────

type Locations = ReadonlyArray<{ path?: string; line?: number | null }> | null | undefined;

interface OpenCall {
  title: string;
  kind: ToolKind | undefined;
  locations: Locations;
}

/** What the source remembers of one agent's turn between updates. */
export interface AcpTrack {
  open: Map<string, OpenCall>;
  thinking: boolean;
}

export const newAcpTrack = (): AcpTrack => ({ open: new Map(), thinking: false });

/** The line the write happened at, when the agent said one (a range of one line: ACP names a position, not a span). */
function rangeAt(locations: Locations, path: string): { start: number; end: number } | undefined {
  const line = (locations ?? []).find((location) => location?.path === path && typeof location.line === "number")?.line;
  return typeof line === "number" && line > 0 ? { start: line, end: line } : undefined;
}

function finishBodies(agentId: string, call: OpenCall, ok: boolean): ProtocolBody[] {
  const path = writtenPathOf(call.kind, call.locations);
  const bodies: ProtocolBody[] = [{ type: "agent.tool", agentId, tool: call.title, phase: "end", label: call.title, ok, mutating: path !== undefined, ...(path ? { path } : {}) }];
  if (path && ok) {
    const range = rangeAt(call.locations, path);
    bodies.push({ type: "file.changed", agentId, path, tool: call.title, change: call.kind === "delete" ? "delete" : call.kind === "move" ? "move" : "edit", ...(range ? { range } : {}) });
  }
  return bodies;
}

/** Pure: what one session update means for the agent running in `agentId`'s chat, updating `track` in place. Reply text is not copied (the chat's own transcript carries it). */
export function mapAcpUpdate(agentId: string, update: SessionUpdate, track: AcpTrack): ProtocolBody[] {
  switch (update.sessionUpdate) {
    case "agent_thought_chunk":
      if (track.thinking) return [];
      track.thinking = true;
      return [{ type: "agent.status", agentId, state: "thinking" }];
    case "tool_call": {
      track.thinking = false;
      const call: OpenCall = { title: update.title, kind: update.kind, locations: update.locations };
      const start: ProtocolBody[] = [
        { type: "agent.status", agentId, state: "executing" },
        { type: "agent.tool", agentId, tool: call.title, phase: "start", label: call.title },
      ];
      if (update.status && FINISHED.has(update.status)) return [...start, ...finishBodies(agentId, call, update.status === "completed")];
      track.open.set(update.toolCallId, call);
      return start;
    }
    case "tool_call_update": {
      const call = track.open.get(update.toolCallId);
      if (!call) return [];
      if (update.title) call.title = update.title;
      if (update.kind) call.kind = update.kind;
      if (update.locations && update.locations.length > 0) call.locations = update.locations;
      if (!update.status || !FINISHED.has(update.status)) return [];
      track.open.delete(update.toolCallId);
      return finishBodies(agentId, call, update.status === "completed");
    }
    case "plan": {
      const current = update.entries.find((entry) => entry.status === "in_progress");
      return current ? [{ type: "agent.status", agentId, task: clipText(current.content) }] : [];
    }
    default:
      return [];
  }
}

interface AcpInput {
  chatId: number;
  localAgent: string;
  update: SessionUpdate;
}

/** The ACP source's map, holding each chat's turn track. The agent is the chat the turn runs in. */
function acpMap(hub: AgentWorldHub, tracks: Map<number, AcpTrack>): (input: AcpInput) => ProtocolBody[] {
  return ({ chatId, localAgent, update }) => {
    const agentId = runAgentId(chatId);
    let track = tracks.get(chatId);
    const bodies: ProtocolBody[] = [];
    if (!track) {
      track = newAcpTrack();
      tracks.set(chatId, track);
      // The run host's own tool echoes for this chat are now redundant (see `AgentWorldHub.claims`).
      hub.claims.add(agentId);
      bodies.push({ type: "agent.joined", agentId, role: "chat", name: localAgent, source: "acp" });
    }
    return [...bodies, ...mapAcpUpdate(agentId, update, track)];
  };
}

// ── The native approval modal, and a launched workforce ────────────────────────────────────────────────────────────────────────

/** Pure: what one prompt event means. The ask carries its own agent, so the answer needs only the ask's id. */
export function mapToolCallPrompt(event: ToolCallPromptEvent): ProtocolBody[] {
  if (event.phase === "answered") {
    return [{ type: "agent.approved", askId: event.askId, approved: event.decision === "apply", by: "person" }];
  }
  // A prompt about a run's paused call is that run's agent (its cell reports the same ask under the same id); else a named sub-agent, else the native turn.
  const keyed = event.runKey !== undefined;
  const agentId = keyed ? runAgentId(event.runKey!) : event.agentName ? namedAgentId(event.agentName) : NATIVE_AGENT_ID;
  const child = keyed ? event.runKey! <= 0 : event.agentName !== undefined;
  return [
    { type: "agent.joined", agentId, role: child ? "child" : "chat", ...(event.agentName ? { name: event.agentName } : {}), source: child ? "child" : "chat" },
    { type: "agent.waiting", agentId, askId: event.askId, kind: "approval", question: clipText(event.label), options: [] },
  ];
}

/** Pure: the protocol bodies a workforce page reported (every other report is not ours; a malformed one throws, so `wire` reports it). */
export function mapWorkforceReport(report: LauncherReport): ProtocolBody[] {
  if (report.kind !== "diagnostics" || report.subject !== AGENT_WORLD_REPORT_SUBJECT) return [];
  const bodies: unknown = JSON.parse(report.text ?? "");
  if (!Array.isArray(bodies) || !bodies.every((body) => typeof (body as { type?: unknown })?.type === "string")) throw new Error("not a list of protocol events");
  return bodies as ProtocolBody[];
}

// ── An outside agent's own report (the `world_report` MCP tool, the Claude Code hook's inbox) ─────────────────────────────────

/** The longest string an outside report may put in a field; longer strings are cut, never rejected. */
export const WORLD_REPORT_MAX_TEXT = 500;
/** The most events one report may carry. */
export const WORLD_REPORT_MAX_EVENTS = 100;
/** An outside agent's id is namespaced, so a report can never speak as a chat run, a sub-agent or the native turn. */
export const reportedAgentId = (id: string): string => `report:${id}`;

/**
 * The ONLY event types an outside agent may report: presence, tools, status, words and files. Asks and their answers
 * (`agent.waiting`, `agent.approved`, `agent.answered`) are the host's alone: a report must never open or settle an approval.
 */
export const WORLD_REPORT_TYPES = new Set(["agent.joined", "agent.tool", "agent.status", "agent.said", "file.changed", "agent.left"]);
/** `waiting` is left out: an agent is waiting only on an ask the host opened. */
export const WORLD_REPORT_STATES = new Set(["idle", "thinking", "executing", "failed", "recovering"]);
const FILE_CHANGES = new Set(["edit", "delete", "move"]);

const cap = (value: string): string => value.slice(0, WORLD_REPORT_MAX_TEXT);
function requiredText(body: Record<string, unknown>, field: string): string {
  const value = body[field];
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${String(body.type)} needs a string ${field}`);
  return cap(value);
}
/** An optional string field: a capped string, or undefined (anything else is dropped). */
const optionalText = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? cap(value) : undefined);
function optional<K extends string>(key: K, value: unknown): Partial<Record<K, string>> {
  const text = optionalText(value);
  return text === undefined ? {} : ({ [key]: text } as Record<K, string>);
}
const optionalBool = <K extends string>(key: K, value: unknown): Partial<Record<K, boolean>> => (typeof value === "boolean" ? ({ [key]: value } as Record<K, boolean>) : {});
const optionalTrue = <K extends string>(key: K, value: unknown): Partial<Record<K, true>> => (value === true ? ({ [key]: true } as Record<K, true>) : {});

function mapWorldReportBody(raw: unknown): ProtocolBody {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("a reported event must be an object");
  const body = raw as Record<string, unknown>;
  if (typeof body.type !== "string" || !WORLD_REPORT_TYPES.has(body.type)) {
    throw new Error("unsupported world report event type");
  }
  const agentId = reportedAgentId(requiredText(body, "agentId"));
  switch (body.type) {
    case "agent.joined": {
      const parent = optionalText(body.parentId);
      return {
        type: "agent.joined", agentId, role: optionalText(body.role) ?? "agent", source: "acp",
        ...optional("name", body.name),
        ...(parent ? { parentId: reportedAgentId(parent) } : {}),
      };
    }
    case "agent.tool": {
      if (body.phase !== "start" && body.phase !== "end") throw new Error("agent.tool needs phase \"start\" or \"end\"");
      return {
        type: "agent.tool", agentId, tool: requiredText(body, "tool"), phase: body.phase,
        ...optional("label", body.label), ...optional("path", body.path), ...optionalBool("ok", body.ok), ...optionalBool("mutating", body.mutating),
      };
    }
    case "agent.status": {
      const state = typeof body.state === "string" && WORLD_REPORT_STATES.has(body.state) ? { state: body.state as Extract<ProtocolBody, { type: "agent.status" }>["state"] } : {};
      return {
        type: "agent.status", agentId, ...state, ...optional("task", body.task), ...optional("output", body.output),
        ...optionalTrue("newRun", body.newRun), ...optionalTrue("settled", body.settled),
      };
    }
    case "agent.said":
      return { type: "agent.said", agentId, text: requiredText(body, "text") };
    case "file.changed": {
      const change = typeof body.change === "string" && FILE_CHANGES.has(body.change) ? { change: body.change as Extract<ProtocolBody, { type: "file.changed" }>["change"] } : {};
      return { type: "file.changed", agentId, path: requiredText(body, "path"), ...optional("tool", body.tool), ...change };
    }
    default:
      return { type: "agent.left", agentId, ...optional("reason", body.reason) };
  }
}

/**
 * Pure: what an outside agent reported, as protocol bodies. One event or a list of at most {@link WORLD_REPORT_MAX_EVENTS};
 * every field is checked and every string capped. Anything malformed throws, so `wire` logs it and nothing is emitted.
 */
export function mapWorldReport(raw: unknown): ProtocolBody[] {
  const list = Array.isArray(raw) ? raw : [raw];
  if (list.length > WORLD_REPORT_MAX_EVENTS) throw new Error(`a report carries at most ${WORLD_REPORT_MAX_EVENTS} events`);
  return list.map(mapWorldReportBody);
}

// ── Install ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface InstalledAgentWorld {
  hub: AgentWorldHub;
  /** Attach to the run host: ONE sink, so the host's replay of known runs reaches the hub once. */
  runSink: RunSink;
  /** Pass to `createVsCodeLocalAgentRuns` (`onUpdate` / `onTurnEnd`). */
  acp: { update(chatId: number, localAgent: string, update: SessionUpdate): void; end(chatId: number): void };
  /** The launcher's `onReport`: a launched workforce reports into the hub. */
  workforce(report: LauncherReport): void;
  /** An outside agent's own report (the `world_report` MCP tool, the Claude Code hook's inbox), checked by `mapWorldReport`. */
  report(raw: unknown): void;
  dispose(): void;
}

/** Build the host's one hub and feed it from every source. */
export function installAgentWorld(log: (line: string) => void = hostLog, agentRefOf?: BrainRunHost["agentRefOf"]): InstalledAgentWorld {
  const hub = createAgentWorldHub({ log });
  const acpTracks = new Map<number, AcpTrack>();
  const run = wire(hub, log, { label: "run message", map: runMap(hub, agentRefOf) });
  const acp = wire(hub, log, { label: "ACP update", map: acpMap(hub, acpTracks) });
  const approvals = wire(hub, log, { label: "approval prompt", map: mapToolCallPrompt, subscribe: observeToolCallPrompts });
  const workforce = wire(hub, log, { label: "workforce report", map: mapWorkforceReport });
  const report = wire(hub, log, { label: "world report", map: mapWorldReport });
  return {
    hub,
    runSink: { post: run.push },
    // The turn ended: forget what was open (the run host's settle releases the claim).
    acp: { update: (chatId, localAgent, update) => acp.push({ chatId, localAgent, update }), end: (chatId) => void acpTracks.delete(chatId) },
    workforce: workforce.push,
    report: report.push,
    dispose() {
      approvals.off();
      hub.dispose();
    },
  };
}
