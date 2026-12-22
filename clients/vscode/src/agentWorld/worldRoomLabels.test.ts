import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("vscode", () => ({
  l10n: {
    t: (message: string, args?: Record<string, string>) =>
      args && typeof args === "object" ? message.replace(/\{(\w+)\}/g, (whole, name: string) => args[name] ?? whole) : message,
  },
}));

import { WORLD_ROOM_LABEL_PREFIX, worldRoomLabels } from "./worldRoomLabels";

/** The ONE Room designer reads these through `roomDesignerLabelsFrom(lookup, "worldRoom")`; the webview's own test checks that rail. */
describe("worldRoomLabels", () => {
  const bundle = worldRoomLabels();

  it("keys every word under the Room designer's prefix, the layouts and kinds by id", () => {
    for (const key of Object.keys(bundle)) expect(key.startsWith(`${WORLD_ROOM_LABEL_PREFIX}.`), key).toBe(true);
    expect(Object.keys(bundle).filter((key) => key.startsWith(`${WORLD_ROOM_LABEL_PREFIX}.layout.`))).toHaveLength(5);
    expect(Object.keys(bundle).filter((key) => key.startsWith(`${WORLD_ROOM_LABEL_PREFIX}.kind.`))).toHaveLength(17);
    expect(bundle[`${WORLD_ROOM_LABEL_PREFIX}.download`]).toBe("Download design");
  });

  it("regression: carries the summary's none / one / many forms, placeholders kept for the webview", () => {
    expect(bundle[`${WORLD_ROOM_LABEL_PREFIX}.summary`]).toBeUndefined();
    expect(bundle[`${WORLD_ROOM_LABEL_PREFIX}.summary.noSeats`]).toBe("No seats");
    expect(bundle[`${WORLD_ROOM_LABEL_PREFIX}.summary.seat`]).toBe("{n} seat");
    expect(bundle[`${WORLD_ROOM_LABEL_PREFIX}.summary.seats`]).toBe("{n} seats");
    expect(bundle[`${WORLD_ROOM_LABEL_PREFIX}.summary.piece`]).toBe("{n} piece");
    expect(bundle[`${WORLD_ROOM_LABEL_PREFIX}.summary.pieces`]).toBe("{n} pieces");
    expect(bundle[`${WORLD_ROOM_LABEL_PREFIX}.summary.area`]).toBe("{area} m²");
  });

  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("has every word in bundle.l10n%s.json", (locale) => {
    const catalog = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8")) as Record<string, string>;
    for (const english of Object.values(bundle)) expect(catalog[english], english).toBeTruthy();
  });
});
