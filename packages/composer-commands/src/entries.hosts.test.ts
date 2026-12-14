import { describe, expect, it } from "vitest";
import { buildComposerCommands, LAUNCH_COMMAND_ID, LOC_COMMAND_ID, STARTER_KIT_COMMAND_ID } from "./entries";

const base = {
  hasWorkspace: true,
  noWorkspaceReason: "open a folder",
  stopLabel: "stop",
  externalLabel: "outside",
  manifestMoveLabel: "move",
};
const byId = (commands: ReturnType<typeof buildComposerCommands>, id: string) => commands.find((command) => command.id === id)!;

describe("buildComposerCommands for hosts without a launcher certificate", () => {
  it("regression: with a trustLabel the launch syntax and choices include trust (VS Code, unchanged)", () => {
    const launch = byId(buildComposerCommands({ ...base, trustLabel: "trust", environments: [{ value: "dev" }] }), LAUNCH_COMMAND_ID);
    expect(launch.syntax).toContain("trust");
    expect(launch.args[0]!.choices!.map((choice) => choice.value)).toEqual(["dev", "external", "stop", "trust"]);
  });

  it("without a trustLabel there is no trust choice and the syntax omits it", () => {
    const launch = byId(buildComposerCommands({ ...base, environments: [{ value: "dev" }] }), LAUNCH_COMMAND_ID);
    expect(launch.syntax).not.toContain("trust");
    expect(launch.args[0]!.choices!.map((choice) => choice.value)).toEqual(["dev", "external", "stop"]);
  });
});

it.each([true, false])("regression: login and logout follow account state without a workspace (%s)", signedIn => {
  const entries = buildComposerCommands({ ...base, hasWorkspace: false, account: { signedIn, signedInLabel: "in", signedOutLabel: "out" } });
  expect(byId(entries, signedIn ? "logout" : "login").availability).toEqual({ ok: true });
  expect(byId(entries, signedIn ? "login" : "logout").availability).toEqual({ ok: false, reason: signedIn ? "in" : "out" });
});

describe("buildComposerCommands: per-command unavailability", () => {
  it("marks exactly the named commands { ok:false, reason } and never hides them", () => {
    const commands = buildComposerCommands({ ...base, unavailable: { [LAUNCH_COMMAND_ID]: "the web cannot launch here" } });
    expect(byId(commands, LAUNCH_COMMAND_ID).availability).toEqual({ ok: false, reason: "the web cannot launch here" });
    expect(byId(commands, STARTER_KIT_COMMAND_ID).availability).toEqual({ ok: true });
    expect(commands.map((command) => command.id)).toContain(LAUNCH_COMMAND_ID);
  });

  it("wins over the workspace answer, and unnamed commands keep it", () => {
    const commands = buildComposerCommands({ ...base, hasWorkspace: false, unavailable: { [LOC_COMMAND_ID]: "no repo" } });
    expect(byId(commands, LOC_COMMAND_ID).availability).toEqual({ ok: false, reason: "no repo" });
    expect(byId(commands, STARTER_KIT_COMMAND_ID).availability).toEqual({ ok: false, reason: "open a folder" });
  });

  it("regression: without `unavailable`, availability is exactly what it was", () => {
    const commands = buildComposerCommands({ ...base, launchUnavailableReason: "remote" });
    expect(byId(commands, LAUNCH_COMMAND_ID).availability).toEqual({ ok: false, reason: "remote" });
    expect(byId(commands, STARTER_KIT_COMMAND_ID).availability).toEqual({ ok: true });
  });
});
