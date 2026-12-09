/**
 * The fields of the Brain (`chat`) object that MIRROR the live turn — its transcript,
 * its tool trace and the run state behind its activity bar — and the one rule about
 * them: they are a projection of session state, not an edit anybody made.
 *
 * ── THE DEFECT THIS CLOSES ───────────────────────────────────────────────────────
 * The board's history checkpoint records every settled board change as an undo step
 * and as a `user/object.edit` journal row. The mirror rewrites the chat object after
 * every tool call, so a single build turn pushed one undo step and one "user" row per
 * call. Measured (session `local-148925cf`, ui 2026.10.45): 37 `object.edit` rows
 * interleaved with the turn's own tool rows, attributed to the person, and an undo
 * depth of 21 — pressing Undo stepped back through the Brain's trace instead of
 * through anything the person did.
 *
 * The writer ({@link brainMirrorData}) and the readers ({@link withoutBrainMirror} for the undo
 * history, {@link settledBrainMirror} for what is stored and synced) live together so the set of
 * mirror fields cannot drift between them. The history ignores every mirror field; the store keeps
 * the authored ones (transcript, finished trace, last answer) as of the last settled turn and never
 * the run-state flags.
 */

/** The chat-object fields the live-turn mirror owns. */
import { isCommandTimelineRow } from './canvasCommandRows';

export const BRAIN_MIRROR_FIELDS =['messages', 'trace', 'brainRunning', 'brainRunStartedAt', 'aiResponse'] as const;

/**
 * The run state: VOLATILE and per tab, never board content - the run-in-progress flags and the run's
 * tool trace. They are never stored or synced (the trace is the live run's own, `useRunSnapshot`, and
 * its durable form is the transcript's step rows, which a reload draws; nothing reads it off the
 * object). The rest of the mirror (the transcript, the last answer) is authored content: it is kept,
 * but only as of the last SETTLED turn, and the last writer wins - see {@link settledBrainMirror}.
 */
export const BRAIN_RUN_STATE_FIELDS = ['brainRunning', 'brainRunStartedAt', 'trace'] as const;
const BRAIN_AUTHORED_FIELDS = BRAIN_MIRROR_FIELDS.filter((field) => !(BRAIN_RUN_STATE_FIELDS as readonly string[]).includes(field));

type BrainMirrorField = typeof BRAIN_MIRROR_FIELDS[number];

/** A transcript row as the Brain object stores it. */
export interface BrainMirrorMessage {
  role: string;
  content: string;
  createdAt: string;
}

/**
 * The mirror fields for the chat object, from the live turn. `trace` is set only when
 * the turn has one, so a finished run's trace stays on the object until the next run
 * produces its own.
 */
export function brainMirrorData(input: {
  timeline: ReadonlyArray<{ messageRole: string; body: string; createdAt: string; metadata?: { step?: unknown; composerCommand?: unknown } }>;
  trace: readonly unknown[];
  running: boolean;
  runStartedAt: number | null;
  priorAiResponse: unknown;
}): Partial<Record<BrainMirrorField, unknown>> {
  // A step is the run's record and a `/` command's row is the host's conversation: neither is what was said to / by the model.
  const said = input.timeline.filter((message) => !message.metadata?.step && !isCommandTimelineRow(message));
  const messages: BrainMirrorMessage[] = said.map((message) => ({
    role: message.messageRole, content: message.body, createdAt: message.createdAt,
  }));
  const lastAnswer = [...said].reverse().find((message) => message.messageRole === 'assistant')?.body;
  return {
    messages,
    ...(input.trace.length ? { trace: input.trace } : {}),
    brainRunning: input.running,
    brainRunStartedAt: input.runStartedAt,
    aiResponse: lastAnswer || input.priorAiResponse,
  };
}

interface GraphNodeShape { id: string; data?: object }

/**
 * The board as it is KEPT (stored, diffed, synced). The run-state flags are always dropped. While a
 * turn is running (`brainRunning`), the live transcript/trace/answer are not kept either: the chat
 * object holds the values of the last settled turn (`held`, the previously kept board), so a run's
 * fourteen tool calls are zero writes and the settled turn is ONE.
 */
export function settledBrainMirror<G extends { nodes: GraphNodeShape[] }>(board: G, held?: G): G {
  const heldById = new Map((held?.nodes ?? []).map((node) => [node.id, node.data as Record<string, unknown> | undefined]));
  return {
    ...board,
    nodes: board.nodes.map((node) => {
      const record = node.data as Record<string, unknown> | undefined;
      if (record?.kind !== 'chat') return node;
      const running = record.brainRunning === true;
      const data = { ...record };
      for (const field of BRAIN_RUN_STATE_FIELDS) delete data[field];
      if (running) {
        const settled = heldById.get(node.id);
        for (const field of BRAIN_AUTHORED_FIELDS) {
          if (settled && field in settled) data[field] = settled[field];
          else delete data[field];
        }
      }
      return { ...node, data };
    }),
  } as G;
}

const sameValue = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Apply the live mirror to the board's chat objects, returning the SAME array (and the same node
 * objects) when no mirrored value changed — a re-render with unchanged values is not an edit, so it
 * must not make the board look changed (it would be diffed, journaled and synced).
 */
export function applyBrainMirror<N extends GraphNodeShape>(nodes: N[], mirrorFor: (node: N) => Record<string, unknown>): N[] {
  let changed = false;
  const next = nodes.map((node) => {
    const record = node.data as Record<string, unknown> | undefined;
    if (record?.kind !== 'chat') return node;
    const mirror = mirrorFor(node);
    if (Object.entries(mirror).every(([key, value]) => sameValue(record[key], value))) return node;
    changed = true;
    return { ...node, data: { ...record, ...mirror } };
  });
  return changed ? next : nodes;
}

/**
 * The board with every chat object's mirror fields removed — what the history
 * checkpoint compares, so a change confined to the mirror is not an undo step.
 * Only `chat` objects are stripped: another kind's `messages` field is its own content.
 */
export function withoutBrainMirror<G extends { nodes: GraphNodeShape[] }>(graph: G): G {
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      const record = node.data as Record<string, unknown> | undefined;
      if (record?.kind !== 'chat') return node;
      const data = { ...record };
      for (const field of BRAIN_MIRROR_FIELDS) delete data[field];
      return { ...node, data };
    }),
  } as G;
}
