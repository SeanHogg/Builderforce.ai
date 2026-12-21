import { expect, it, vi } from "vitest";
import { closeOutDecision } from "../../src/index.js";

const evidence = { shipped: true, verified: true, hasTicket: true, openPlaceholders: 0 };

it.each([{ shipped: false }, { verified: false }, { hasTicket: false }, { openPlaceholders: 1 }])(
  "regression: incomplete evidence %j cannot finish or close a ticket", missing => {
    const pending = vi.fn(() => false);
    expect(closeOutDecision({ ...evidence, ...missing }, pending)).toEqual({ finishing: false, reviewHeld: false, mayClose: false });
    expect(pending).not.toHaveBeenCalled();
  },
);

it("regression: a pending review prevents ticket closure without another model continuation", () => {
  expect(closeOutDecision(evidence, () => true)).toEqual({ finishing: true, reviewHeld: true, mayClose: false });
  expect(closeOutDecision(evidence, () => false)).toEqual({ finishing: true, reviewHeld: false, mayClose: true });
});
