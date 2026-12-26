import { describe, expect, it } from "vitest";
import {
  buildDiscordComponentCustomId,
  buildDiscordModalCustomId,
  DISCORD_COMPONENT_CUSTOM_ID_KEY,
  DISCORD_MODAL_CUSTOM_ID_KEY,
  parseDiscordComponentCustomIdForCarbon,
  parseDiscordModalCustomIdForCarbon,
} from "./components.js";

describe("regression: Carbon custom id parsers claim only their own key", () => {
  const componentId = buildDiscordComponentCustomId({ componentId: "btn_1" });
  const modalId = buildDiscordModalCustomId("mdl_1");

  it("passes the wildcard registration through", () => {
    expect(parseDiscordComponentCustomIdForCarbon("*")).toEqual({ key: "*", data: {} });
    expect(parseDiscordModalCustomIdForCarbon("*")).toEqual({ key: "*", data: {} });
  });

  it("maps its own ids to the wildcard key and keeps the data", () => {
    expect(parseDiscordComponentCustomIdForCarbon(componentId)).toMatchObject({
      key: "*",
      data: { cid: "btn_1" },
    });
    expect(parseDiscordModalCustomIdForCarbon(modalId)).toMatchObject({
      key: "*",
      data: { mid: "mdl_1" },
    });
  });

  it("leaves the other parser's ids under their own key", () => {
    expect(parseDiscordComponentCustomIdForCarbon(modalId).key).toBe(DISCORD_MODAL_CUSTOM_ID_KEY);
    expect(parseDiscordModalCustomIdForCarbon(componentId).key).toBe(
      DISCORD_COMPONENT_CUSTOM_ID_KEY,
    );
  });
});
