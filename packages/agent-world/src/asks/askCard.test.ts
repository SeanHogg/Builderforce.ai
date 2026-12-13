import { describe, expect, it } from "vitest";
import type { WorldAsk } from "../worldModel.js";
import { askCard, askCards } from "./askCard.js";

const approval: WorldAsk = {
  id: "ask-1",
  agentId: "agent-1",
  kind: "approval",
  question: "Allow the write?",
  options: [],
  tool: "write_file",
  ts: 1,
};

const second: WorldAsk = { ...approval, id: "ask-2", question: "Allow the second write?" };

const question: WorldAsk = {
  id: "q1",
  agentId: "agent-1",
  kind: "question",
  question: "Which file?",
  options: ["Keep", "Drop"],
  ts: 2,
};

const transcriptKeys = ["transcript", "messages", "said", "chat"] as const;

describe("askCard", () => {
  it("uses the overlay, the panel, or the agent from presentationFor", () => {
    expect(askCard(approval, { focused: true, panelOpen: false }).presentation).toBe("overlay");
    expect(askCard(approval, { focused: true, panelOpen: true }).presentation).toBe("panel");
    expect(askCard(approval, { focused: false, panelOpen: true }).presentation).toBe("agent");
  });

  it("paints an approval as a card with approve and deny, and no chat transcript", () => {
    const card = askCard(approval, { focused: true, panelOpen: false });
    expect(card.form).toBe("card");
    expect(card.className).toBe("ds-card");
    expect(card.question).toBe("Allow the write?");
    expect(card.tool).toBe("write_file");
    expect(card.actions.map((action) => [action.verb, action.decision])).toEqual([
      ["approve", { askId: "ask-1", approved: true }],
      ["deny", { askId: "ask-1", approved: false }],
    ]);
    expect(JSON.stringify(card)).not.toMatch(/#[0-9a-f]{3,8}/i);
    for (const key of transcriptKeys) expect(card).not.toHaveProperty(key);
  });

  it("offers a question's options and no transcript", () => {
    const card = askCard(question, { focused: true, panelOpen: false });
    expect(card.actions.map((action) => action.option)).toEqual(["Keep", "Drop"]);
    expect(card.actions.every((action) => action.decision.askId === "q1" && action.verb === "answer")).toBe(true);
    for (const key of transcriptKeys) expect(card).not.toHaveProperty(key);
  });

  it("a pill on the agent has no answer buttons until it is the focus", () => {
    const pill = askCard(approval, { focused: false, panelOpen: false, pill: true });
    expect(pill.presentation).toBe("agent");
    expect(pill.form).toBe("pill");
    expect(pill.className).toBe("ds-chip");
    expect(pill.actions).toEqual([]);
    const focused = askCard(second, { focused: true, panelOpen: false, pill: true });
    expect(focused.presentation).toBe("overlay");
    expect(focused.form).toBe("card");
    expect(focused.actions).toHaveLength(2);
  });
});

describe("askCards", () => {
  it("keeps the first ask on an agent as a card and the rest as pills", () => {
    const cards = askCards([approval, second], undefined, false);
    expect(cards.map((card) => [card.id, card.presentation, card.form])).toEqual([
      ["ask-1", "agent", "card"],
      ["ask-2", "agent", "pill"],
    ]);
    expect(cards[1]?.actions).toEqual([]);
  });

  it("draws the focused ask as the overlay even when it is not the first", () => {
    const cards = askCards([approval, second], "ask-2", false);
    expect(cards.map((card) => [card.presentation, card.form])).toEqual([
      ["agent", "card"],
      ["overlay", "card"],
    ]);
    const inPanel = askCards([approval, second], "ask-2", true);
    expect(inPanel[1]?.presentation).toBe("panel");
  });
});
