/**
 * The user's ask of a run spec, as plain text. Split from `brainRunHost.ts`.
 */

import { resolveContinuation } from "@builderforce/agent-stall";
import type { RunSpec } from "../child/childRunHost";

/** The user's ask, whether the panel sent a string or multimodal parts. */
export function askedText(turn: RunSpec["userTurn"]): string | undefined {
  if (typeof turn === "string") {
    const asked = turn.replace(/\s+/g, " ").trim();
    return asked || undefined;
  }
  if (!Array.isArray(turn)) return undefined;
  const parts: string[] = [];
  for (const part of turn) {
    if (part && typeof part === "object" && part.type === "text" && typeof part.text === "string") {
      parts.push(part.text);
    }
  }
  const asked = parts.join(" ").replace(/\s+/g, " ").trim();
  return asked || undefined;
}

/**
 * The ask the run's CONTEXT is built from. A bare continuation ("implement") names nothing, so
 * the task context pack, recall and repo resolution would read a one-word request (chat #177161);
 * it is anchored to the person's own earlier ask instead. The persisted seed rows the person
 * wrote count; rows the request lists as injected (`injectedTurnIds`) do not — the same rule as
 * `personMarkedRunTurns` in brain-embedded. The literal words stay `askedText`'s (the prompt note).
 */
export function anchoredAsk(p: Pick<RunSpec, "userTurn" | "seed" | "seedIds" | "injectedTurnIds">): string | undefined {
  const asked = askedText(p.userTurn);
  if (!asked || !p.seed?.length) return asked;
  const injected = new Set(p.injectedTurnIds ?? []);
  const prior: string[] = [];
  let previousAssistantText: string | undefined;
  p.seed.forEach((m, i) => {
    if (m.role === "assistant") {
      previousAssistantText = askedText(m.content as RunSpec["userTurn"]) ?? previousAssistantText;
      return;
    }
    if (m.role !== "user") return;
    const id = p.seedIds?.[i];
    if (id !== undefined && injected.has(id)) return;
    const text = askedText(m.content as RunSpec["userTurn"]);
    if (text) prior.push(text);
  });
  // The ONE continuation decision, shared with the Brain run preamble (`readRequest`).
  return resolveContinuation({ latest: asked, priorAsks: prior, previousAssistantText }).request;
}
