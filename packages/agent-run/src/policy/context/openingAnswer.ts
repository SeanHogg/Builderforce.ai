import type { ContextPack, ContextSource, RunTask } from "../../contract.js";

/** A text-only classifier must not silently discard an attached file or an inline image. */
function hasMedia(task: RunTask): boolean {
  return !!task.attachments?.length || !!task.transcript?.some(row =>
    row.role === "user" && row.parts?.some(part => part.type !== "text"));
}

/** Run once when the context pack is built. Only a confirmed adoption can settle a request. */
export async function prefetchContext(task: RunTask, pack: ContextPack, source: ContextSource, signal?: AbortSignal): Promise<ContextPack> {
  const request = (task.request ?? task.prompt).trim();
  if (!source.prefetch || !request || pack.answer || pack.prefetch || signal?.aborted || hasMedia(task)) return pack;
  let answer: string | undefined;
  try {
    const pass = await source.prefetch(request, {
      ...(signal ? { signal } : {}),
      async adopt({ result }) {
        if (signal?.aborted || !result.text.trim() || answer !== undefined) return false;
        answer = result.text;
        return true;
      },
    });
    if (pass && !signal?.aborted) {
      return { ...pack, prefetch: answer ? { answer, tail: [] } : { tail: pass.tail } };
    }
  } catch {
    // A failed optional gate leaves the host pack intact.
  }
  return pack;
}

export type OpeningAnswer = { text: string; source: "prefetch" | "memory" };

/** The request of a FRESH conversation (no media, work, delegation or earlier exchange), or undefined when the run is not one. */
function freshRequest(task: RunTask): string | undefined {
  if (hasMedia(task) || task.assignedWork?.length || task.dispatch.parentRunId !== undefined ||
      task.dispatch.source === "subagent" || task.transcript?.some(row => row.role === "assistant" || row.role === "tool")) return;
  // A second user row is a follow-up: counted without copying the transcript, stopping at the second.
  let users = 0;
  for (const row of task.transcript ?? []) if (row.role === "user" && ++users > 1) return;
  return (task.request ?? task.prompt).trim();
}

/** A standalone greeting, answered in kind. */
function greetingOf(request: string): OpeningAnswer | undefined {
  const greeting = /^(hi|hello|hola|bonjour|hallo|olá|你好|こんにちは)[!.]?$/iu.exec(request);
  if (!greeting) return;
  const word = greeting[1]!;
  return { text: word.charAt(0).toUpperCase() + word.slice(1) + "!", source: "prefetch" };
}

/**
 * The greeting answer, read off the TASK alone: no pack, no recall, no host read. The kernel asks this BEFORE it builds the
 * context pack, so a standalone greeting never waits on (or pays for) work its answer does not use. Same text as `openingAnswer`.
 */
export function greetingAnswer(task: RunTask): OpeningAnswer | undefined {
  const request = freshRequest(task);
  return request === undefined ? undefined : greetingOf(request);
}

/** Only a standalone greeting or an unambiguous recorded decision can end a fresh conversation. */
export function openingAnswer(task: RunTask, pack: ContextPack, memories: readonly string[] = []): OpeningAnswer | undefined {
  if (pack.prefetch?.answer) return { text: pack.prefetch.answer, source: "prefetch" };
  const request = freshRequest(task);
  if (request === undefined) return;
  const greeting = greetingOf(request);
  if (greeting) return greeting;

  const question = /^what did we decide about (?:the )?([\p{L}\p{N} -]{2,100})\??$/iu.exec(request);
  if (!question) return;
  const topic = question[1]!.toLowerCase().trim();
  const matches = new Set<string>();
  // Accept only a one-line declaration. Require an exact subject, so a nearby decision
  // about a different branch or environment cannot answer this question.
  for (const line of [...memories, ...pack.recall]) {
    const record = /^(?:(?:\[memory [^\]\r\n]+\] )?decision\.[\w.-]+(?: — |: ))?Decision on record: ((?:the )?([\p{L}\p{N} -]+?) (is named|is|will be|uses) [^\r\n]{1,240})$/iu.exec(line.trim());
    if (!record) continue;
    const subject = record[2]!.toLowerCase();
    if (topic === subject || (record[3]!.toLowerCase() === "is named" && topic === subject + " name")) matches.add(record[1]!);
  }
  if (matches.size === 1) return { text: [...matches][0]!, source: "memory" };
}
