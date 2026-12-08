/**
 * The PURE half of parking a run on `ask_human`: the shape of the conversation frozen at the pause and the
 * rules that keep it valid when it is replayed. Split out of `executionPause.ts` (which owns the approval,
 * the lane routing and the persistence, and re-exports everything here) so the transcript rules are testable
 * without a database.
 */

/** The cloud surfaces a pause can happen on. `durable` resumes from its DO cursor;
 *  the other two are exit-and-redispatch and resume from {@link PausedLoopState}. */
export type PausedSurface = 'durable' | 'container' | 'github_actions';

/**
 * The in-process loop state an exit-and-redispatch surface hands back so its
 * successor picks up mid-conversation instead of restarting the task.
 *
 * Deliberately the SAME three fields both image loops already keep (`messages`,
 * `writtenPaths`, the step index) — no surface-specific shape, so one resume path
 * serves both.
 */
export interface PausedLoopState {
  messages: Array<Record<string, unknown>>;
  writtenPaths: string[];
  /** Steps already spent, so the resumed run gets the REMAINING budget and a
   *  question asked on step 38 of 40 cannot buy a fresh 40. */
  step: number;
}

export function parseSurface(value: string | null | undefined): PausedSurface {
  return value === 'container' || value === 'github_actions' ? value : 'durable';
}

export function parseLoopState(raw: string | null | undefined): PausedLoopState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PausedLoopState>;
    if (!Array.isArray(parsed.messages)) return null;
    return {
      messages: parsed.messages as Array<Record<string, unknown>>,
      writtenPaths: Array.isArray(parsed.writtenPaths) ? parsed.writtenPaths.filter((p): p is string => typeof p === 'string') : [],
      step: typeof parsed.step === 'number' && Number.isFinite(parsed.step) ? parsed.step : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Coerce whatever the image sent into a {@link PausedLoopState}. The container is a
 * separate deployable, so its payload is UNTRUSTED shape-wise (an older image may
 * send nothing at all) — an unusable payload degrades to "no resume state", which
 * makes the resumed run restart the task rather than crash.
 */
export function coercePausedLoopState(args: Record<string, unknown>): PausedLoopState | null {
  const messages = Array.isArray(args.messages) ? (args.messages as Array<Record<string, unknown>>) : null;
  if (!messages || messages.length === 0) return null;
  return {
    messages,
    writtenPaths: Array.isArray(args.writtenPaths) ? (args.writtenPaths as unknown[]).filter((p): p is string => typeof p === 'string') : [],
    step: typeof args.step === 'number' && Number.isFinite(args.step) ? args.step : 0,
  };
}

/** What the model is told the `ask_human` call returned. Lives here rather than in
 *  either image so both surfaces resume with the identical transcript. */
export const PAUSED_TOOL_RESULT_NOTE =
  'Question sent to a human. Stop now WITHOUT reporting success or failure — this run is parked and will be restarted with the answer.';

/**
 * Close the tool-call pairing before the conversation is frozen.
 *
 * An assistant turn that carries `tool_calls` MUST be followed by one `tool`
 * message per call — every vendor rejects a request where one dangles. On the
 * pause path that invariant is easy to break twice over: the `ask_human` call's own
 * result is not in `messages` yet (the image posts this op from inside the tool
 * handler, before pushing the result), and if the model emitted `ask_human`
 * alongside other calls, the ones after it never run at all because the loop stops.
 *
 * Both leave a dangling call, and the failure would surface much later and
 * somewhere else — as a 400 on the FIRST llm step of the resumed run, i.e. exactly
 * when a human has finally answered. So the transcript is completed here, at the
 * moment it is written down: the asking call gets its real paused result, anything
 * still open gets an honest "not executed", and a call that already has a result is
 * left alone.
 *
 * Pure, so the rule is testable without a container.
 */
export function withPausedToolResults(
  messages: Array<Record<string, unknown>>,
  args: { askToolCallId?: string; toolCallIds?: string[] },
): Array<Record<string, unknown>> {
  const askId = args.askToolCallId?.trim() ?? '';
  const ids = (args.toolCallIds ?? []).filter((id) => typeof id === 'string' && id.trim());
  const all = askId && !ids.includes(askId) ? [askId, ...ids] : ids;
  if (all.length === 0) return messages;
  const answered = new Set(
    messages
      .filter((m) => m.role === 'tool' && typeof m.tool_call_id === 'string')
      .map((m) => m.tool_call_id as string),
  );
  const additions = all
    .filter((id) => !answered.has(id))
    .map((id) => ({
      role: 'tool',
      tool_call_id: id,
      content: JSON.stringify(id === askId
        ? { ok: true, paused: true, note: PAUSED_TOOL_RESULT_NOTE }
        : { ok: false, error: 'Not executed — the run paused on a human question before reaching this call. Decide whether it is still needed once you have the answer.' }),
    }));
  return additions.length > 0 ? [...messages, ...additions] : messages;
}
