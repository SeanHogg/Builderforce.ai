import { describe, expect, it } from "vitest";
import { createButtonMenu, createLinkMenu } from "./template-messages.js";

describe("LINE menus", () => {
  it("regression: button menus send text and link menus open URLs, capped at 4 actions", () => {
    const five = Array.from({ length: 5 }, (_, index) => `L${index}`);

    const buttons = createButtonMenu(
      "Title",
      "Text",
      five.map((label) => ({ label, text: `say ${label}` })),
      { altText: "alt" },
    );
    const links = createLinkMenu(
      "Title",
      "Text",
      five.map((label) => ({ label, url: `https://x/${label}` })),
    );

    expect(buttons.altText).toBe("alt");
    expect(links.altText).toBe("Title: Text");
    const actionsOf = (message: typeof buttons) =>
      (message.template as { actions: unknown[] }).actions;
    expect(actionsOf(buttons)).toHaveLength(4);
    expect(actionsOf(buttons)[0]).toEqual({ type: "message", label: "L0", text: "say L0" });
    expect(actionsOf(links)).toHaveLength(4);
    expect(actionsOf(links)[0]).toEqual({ type: "uri", label: "L0", uri: "https://x/L0" });
  });
});
