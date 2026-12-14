/**
 * AskCard: the paint for one open ask. Overlay and panel are full cards; an ask that is not the
 * focus stays on its agent, and every ask after that agent's first is a pill. Pure. No DOM and
 * no chat transcript — the card is the question and the answers, nothing the agent said.
 */
import { LAYER_CLASS, LAYER_TOKEN } from "../layer/tokens.js";
import type { WorldAsk } from "../activityModel.js";
import { presentationFor, type AskPresentation } from "./ask.js";
import type { AskDecision } from "../activityModel.js";

/** A full card, or a compact pill (an ask past the first on its agent). */
export type AskCardForm = "card" | "pill";

export interface AskCardAction {
  id: string;
  verb: "approve" | "deny" | "answer";
  /** A question's choice. An approval's yes and no have none. */
  option?: string;
  decision: AskDecision;
  className: string;
  /** Button colour token (`var(--bf-…)`). The host does not invent a colour. */
  color: string;
}

export interface AskCard {
  id: string;
  agentId: string;
  kind: WorldAsk["kind"];
  question: string;
  tool?: string;
  options: readonly string[];
  presentation: AskPresentation;
  form: AskCardForm;
  /** Empty on a pill: focusing it opens the card, which is where the person answers. */
  actions: readonly AskCardAction[];
  className: string;
  style: { background: string; color: string; outline: string };
}

export interface AskCardInput {
  focused: boolean;
  panelOpen: boolean;
  /** Compact. Applies only while the ask is drawn on its agent; the overlay and the panel stay cards. */
  pill?: boolean;
}

function button(ask: WorldAsk, verb: AskCardAction["verb"], decision: AskDecision, color: string, option?: string): AskCardAction {
  const suffix = option === undefined ? verb : `option:${ask.options.indexOf(option)}`;
  return {
    id: `${ask.id}:${suffix}`,
    verb,
    ...(option !== undefined ? { option } : {}),
    decision,
    className: LAYER_CLASS.button,
    color,
  };
}

function actionsFor(ask: WorldAsk): AskCardAction[] {
  if (ask.kind === "approval") {
    return [
      button(ask, "approve", { askId: ask.id, approved: true }, LAYER_TOKEN.success),
      button(ask, "deny", { askId: ask.id, approved: false }, LAYER_TOKEN.danger),
    ];
  }
  if (ask.options.length === 0) return [button(ask, "answer", { askId: ask.id, approved: true }, LAYER_TOKEN.onAccent)];
  return ask.options.map((option) => button(ask, "answer", { askId: ask.id, approved: true, answer: option }, LAYER_TOKEN.onAccent, option));
}

/** One ask, placed by `presentationFor`. */
export function askCard(ask: WorldAsk, input: AskCardInput): AskCard {
  const presentation = presentationFor(ask, input.focused, input.panelOpen);
  const form: AskCardForm = presentation === "agent" && input.pill === true ? "pill" : "card";
  return {
    id: ask.id,
    agentId: ask.agentId,
    kind: ask.kind,
    question: ask.question,
    ...(ask.tool !== undefined ? { tool: ask.tool } : {}),
    options: [...ask.options],
    presentation,
    form,
    actions: form === "pill" ? [] : actionsFor(ask),
    className: form === "pill" ? LAYER_CLASS.chip : LAYER_CLASS.card,
    style: {
      background: LAYER_TOKEN.surface,
      color: LAYER_TOKEN.text,
      outline: LAYER_TOKEN.focus,
    },
  };
}

/**
 * Every open ask, in the order the world holds them. The focused one is the overlay or the panel.
 * On each agent the first ask is a card and the rest are pills.
 */
export function askCards(asks: readonly WorldAsk[], focusedId: string | undefined, panelOpen: boolean): AskCard[] {
  const seen = new Map<string, number>();
  return asks.map((ask) => {
    const index = seen.get(ask.agentId) ?? 0;
    seen.set(ask.agentId, index + 1);
    return askCard(ask, { focused: ask.id === focusedId, panelOpen, pill: index > 0 });
  });
}
