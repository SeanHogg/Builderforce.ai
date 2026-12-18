/**
 * The harness of the fold-restart tests (`foldRestart.test.ts`): the extension host's REAL durable chat store
 * (`createDurableLocalFirstStore` over a temp directory, the same `createLocalBrainPersistence` the host wires in
 * `localFirstStore.ts`), a persistence port that can "crash the process" at each point of a fold's durable write, a
 * scripted model that answers the transcript summarizer and the run's turns, and the read-back a restarted host seeds
 * its next run from (`transcriptSeedOf`).
 *
 * A fold is made durable as ONE row (`runFoldMarker.ts` `persistFoldMarker`): the summary AND its cursor
 * (`keepFromId`, where the verbatim part begins) are written in one store transaction, and the source rows are never
 * rewritten or pruned. So the crash points are: before that row is durable, after it is durable (before anything else
 * the run writes), and a torn journal frame in the middle of writing it.
 */

import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import {
  contentText,
  createLocalBrainPersistence,
  resetBrainRunStore,
  transcriptSeedOf,
  type BrainMessage,
  type BrainRunPersistence,
} from "@seanhogg/builderforce-brain-embedded";
import { consolidationMarkerOf, TRANSCRIPT_SUMMARY_PROMPT } from "@seanhogg/builderforce-memory/working";
import type { ScriptedTurn, TurnContext } from "../../harness/fakeGateway";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "../localFirst/durableLocalFirstStore";
import { activePartitions, VSIX_KNOWN_PARTITIONS } from "../localFirst/localFirstPartitionRegistry";
import { createBrainRunHost } from "./brainRunHost";
import { ports, start, toolDef } from "./brainRunHostTestKit";

/** Where the host process dies while a fold's summary row is written. */
export type CrashAt = "never" | "before-summary-durable" | "after-summary-durable" | "torn-summary-frame";

/** One boot of the extension host over a storage directory: everything in it is lost on restart except the directory. */
export interface Machine {
  root: string;
  partitioned: boolean;
  store: DurableLocalFirstStore;
  persistence: ReturnType<typeof createLocalBrainPersistence>;
  /** The run's persistence port, with the crash injected. */
  port: BrainRunPersistence;
  /** Every row a write ACKNOWLEDGED before the crash: what a restart must still hold. */
  acked: BrainMessage[];
  crashed: boolean;
  /** Writes started and not yet settled (the fold's marker write is fire-and-forget). */
  inFlight: number;
  /** Journal size before / after the torn summary write, when `torn-summary-frame` fired. */
  torn?: { before: number; after: number };
  runErrors: unknown[];
}

const directories: string[] = [];

export async function storageDirectory(): Promise<string> {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-fold-restart-"));
  directories.push(root);
  return root;
}

export async function removeStorageDirectories(): Promise<void> {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })));
}

export const isMarker = (row: { metadata?: string | null }): boolean => consolidationMarkerOf({ metadata: row.metadata ?? null }) !== null;

const isMarkerWrite = (messages: ReadonlyArray<{ metadata?: string }>): boolean => messages.some((m) => isMarker(m));

/** Boot the host over `root`: a fresh store, persistence and run store - nothing in memory survives from an earlier boot. */
export function boot(root: string, crashAt: CrashAt = "never", partitioned = true): Machine {
  resetBrainRunStore();
  const store = partitioned
    ? createDurableLocalFirstStore(root, { partitions: VSIX_KNOWN_PARTITIONS, activePartitions: (declared) => activePartitions(declared) })
    : createDurableLocalFirstStore(root);
  // As the host wires it (`localFirstStore.ts`): the history is read as soon as the journal's state is in memory.
  const persistence = createLocalBrainPersistence({ store: { ...store, read: (work) => store.readWhenLoaded(work) }, deviceId: "d", summarizeUnavailable: "unavailable" });
  const machine: Machine = { root, partitioned, store, persistence, port: undefined as unknown as BrainRunPersistence, acked: [], crashed: false, inFlight: 0, runErrors: [] };
  const gone = (): Error => new Error("the host process is gone");
  const write = async (chatId: Parameters<BrainRunPersistence["sendMessages"]>[0], messages: Parameters<BrainRunPersistence["sendMessages"]>[1]): Promise<BrainMessage[]> => {
    if (machine.crashed) throw gone();
    if (crashAt !== "never" && isMarkerWrite(messages)) {
      if (crashAt === "before-summary-durable") {
        machine.crashed = true;
        throw gone();
      }
      if (crashAt === "torn-summary-frame") {
        const before = nodeFs.statSync(store.journalFile).size;
        await persistence.sendMessages(chatId, messages);
        const after = nodeFs.statSync(store.journalFile).size;
        // The process died half way through writing the frame: only its first half reached the disk.
        nodeFs.truncateSync(store.journalFile, before + Math.floor((after - before) / 2));
        machine.torn = { before, after };
        machine.crashed = true;
        throw gone();
      }
      const rows = await persistence.sendMessages(chatId, messages);
      machine.acked.push(...rows);
      machine.crashed = true; // durable, then the process dies before anything else is written
      return rows;
    }
    const rows = await persistence.sendMessages(chatId, messages);
    machine.acked.push(...rows);
    return rows;
  };
  machine.port = {
    sendMessages: async (chatId, messages) => {
      machine.inFlight += 1;
      try {
        return await write(chatId, messages);
      } finally {
        machine.inFlight -= 1;
      }
    },
    getMessages: (chatId, limit) => persistence.getMessages(chatId, limit),
  };
  return machine;
}

/** Restart: discard every in-memory structure and reopen the same durable storage. */
export const restart = (machine: Machine, crashAt: CrashAt = "never"): Machine => boot(machine.root, crashAt, machine.partitioned);

/** The tag a seeded row carries, so a summarizer's input can be checked for exactly which rows it was handed. */
export const tagOf = (n: number): string => `[r${String(n).padStart(3, "0")}]`;

/** Persist `count` alternating user / assistant rows (starting with a user row), tagged from `from`. */
export async function seedRows(machine: Machine, chatId: number, count: number, from = 0): Promise<Map<string, number>> {
  const rows = await machine.port.sendMessages(chatId, Array.from({ length: count }, (_, i) => ({
    role: i % 2 === 0 ? "user" : "assistant",
    content: `${tagOf(from + i)} ${i % 2 === 0 ? "question about the parser" : "answer about the parser"}`,
  })));
  return new Map(rows.map((row) => [String(row.content).slice(0, 6), row.id]));
}

/** The system prompt `start` (`brainRunHostTestKit.ts`) opens every run with. */
const RUN_SYSTEM_PROMPT = "You are the BuilderForce IDE agent.";

/** A model whose summarizer answers (or fails) and whose run calls a lookup tool twice, then answers. */
export interface ScriptedModel {
  script: (ctx: TurnContext) => ScriptedTurn;
  /** The rendered transcript each summary call was handed. */
  summaryInputs: string[];
  /** Every run-turn request (summary calls excluded): what the model was SHOWN. */
  turns: TurnContext["messages"][];
}

export function scriptedModel(label: string, summary: "ok" | "fail" = "ok"): ScriptedModel {
  const model: ScriptedModel = { script: () => ({ text: "" }), summaryInputs: [], turns: [] };
  let summaries = 0;
  model.script = (ctx) => {
    if (contentText(ctx.messages[0]?.content ?? "") === TRANSCRIPT_SUMMARY_PROMPT) {
      model.summaryInputs.push(contentText(ctx.messages[1]?.content ?? ""));
      if (summary === "fail") return { throws: new Error("summary model unavailable") };
      summaries += 1;
      return { text: `SUMMARY-${label}-${summaries}` };
    }
    // Only the run's own turns (its system prompt, `start`'s) are what the model was shown; any other utility call is not.
    if (contentText(ctx.messages[0]?.content ?? "").includes(RUN_SYSTEM_PROMPT)) model.turns.push(ctx.messages);
    const answered = ctx.messages.filter((m) => m.role === "tool").length;
    if (ctx.advertised.includes("lookup_notes") && answered < 2) {
      return { toolCalls: [{ name: "lookup_notes", args: { path: `src/file${answered}.ts` }, id: `lookup-${label}-${answered}` }] };
    }
    return { text: "Done." };
  };
  return model;
}

/**
 * One run on the chat, as the host starts it: the user's turn is persisted, the history before it is the seed
 * (`transcriptSeedOf`, scoped to the last fold marker), then the run, then every write it issued has settled.
 */
export async function runTurn(machine: Machine, chatId: number, objective: string, model: ScriptedModel): Promise<void> {
  const history = await machine.persistence.getMessages(chatId);
  const [turn] = await machine.port.sendMessages(chatId, [{ role: "user", content: objective }]);
  const seed = transcriptSeedOf(history);
  const host = createBrainRunHost(ports({
    script: model.script,
    tools: [toolDef("lookup_notes", { result: { ok: true, content: "notes" } })],
    persistence: machine.port,
  }));
  try {
    await start(chatId, host, { userTurn: objective, userTurnMessageId: turn!.id, seed: seed.messages, seedIds: seed.ids }).catch((error: unknown) => {
      // A crashed process's run ends in a persist failure: recorded, and asserted on by the caller where it matters.
      machine.runErrors.push(error);
    });
    const deadline = Date.now() + 10_000;
    while (machine.inFlight > 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
  } finally {
    host.dispose();
  }
}

/** What a restarted host reads back: every row, the fold markers, and the seed its next run starts from. */
export async function readBack(machine: Machine, chatId: number) {
  const rows = await machine.persistence.getMessages(chatId);
  const markers = rows.filter(isMarker);
  const latest = markers.at(-1);
  const keepFromId = latest ? consolidationMarkerOf({ metadata: latest.metadata ?? null })?.keepFromId : undefined;
  return {
    rows,
    markers,
    latest,
    keepFromId,
    seed: transcriptSeedOf(rows),
    /** The seed the same history would give with no fold at all: every model-visible row. */
    unfolded: transcriptSeedOf(rows.filter((row) => !isMarker(row))),
  };
}

/** Tool rows answering no call, and calls with no result, in one request the model was shown. */
export function unpairedTools(messages: TurnContext["messages"]): string[] {
  type Row = { role: string; tool_call_id?: string; tool_calls?: Array<{ id?: string }> };
  const rows = messages as unknown as Row[];
  const problems: string[] = [];
  rows.forEach((row, i) => {
    if (row.role === "tool" && !rows.slice(0, i).some((p) => p.role === "assistant" && (p.tool_calls ?? []).some((c) => c.id === row.tool_call_id))) {
      problems.push(`orphaned result ${row.tool_call_id}`);
    }
    for (const call of row.role === "assistant" ? row.tool_calls ?? [] : []) {
      if (!rows.slice(i + 1).some((r) => r.role === "tool" && r.tool_call_id === call.id)) problems.push(`unanswered call ${call.id}`);
    }
  });
  return problems;
}
