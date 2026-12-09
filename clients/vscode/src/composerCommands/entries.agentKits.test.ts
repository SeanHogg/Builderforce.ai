import { describe, expect, it } from "vitest";
import { buildComposerCommands, starterKitChoices } from "@builderforce/composer-commands";

describe("/starter-kit entry — agent kits", () => {
  it("regression: lists the standalone agent kits first, so completion and /help offer them", () => {
    const kits = starterKitChoices();
    expect(kits.slice(0, 2).map((kit) => kit.value)).toEqual(["agents", "growth-workforce"]);
    expect(kits.slice(0, 2).every((kit) => kit.category === "agents")).toBe(true);
  });

  it("regression: the example stays an app kit with an extra (an agent kit first in the list must not become `agents --with postgres`)", () => {
    const entry = buildComposerCommands({
      hasWorkspace: true, noWorkspaceReason: "open a folder", stopLabel: "stop", trustLabel: "trust", externalLabel: "open", manifestMoveLabel: "move",
    }).find((command) => command.id === "starter-kit")!;
    expect(entry.example).toMatch(/^\/starter-kit react-node/);
    expect(entry.args![0]!.choices!.some((choice) => choice.value === "growth-workforce")).toBe(true);
  });
});
