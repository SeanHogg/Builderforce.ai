import { expect, it } from "vitest";
import { openedAt } from "./openedAt";

const session = { id: "s1", title: "One", durable: true };

it("regression: what the address asks for goes with the session", () => {
  expect(openedAt(session, { query: "focus=mail&share=1" })).toEqual({ ...session, query: "focus=mail&share=1", focusId: "mail", focusRequest: expect.any(Number) });
  expect(openedAt(session, { focusId: "note" })).toMatchObject({ focusId: "note" });
  expect(openedAt(session, { chat: true })).toMatchObject({ chat: true });
});

it("regression: the same opening asked for again is another one", () => {
  const first = openedAt(session, { query: "focus=mail" }), again = openedAt(session, { query: "focus=mail" });
  expect(again.focusRequest).toBeGreaterThan(first.focusRequest!);
});

it("regression: a session that is only shown stays as it is", () => {
  expect(openedAt(session, {})).toBe(session);
  expect(openedAt(session, { query: "" })).toBe(session);
});
