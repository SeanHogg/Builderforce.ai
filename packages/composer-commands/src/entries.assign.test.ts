import { expect, it } from "vitest";
import { ASSIGN_COMMAND_ID, buildComposerCommands } from "./entries";

const base = { hasWorkspace: false, noWorkspaceReason: "open a folder", stopLabel: "stop", externalLabel: "outside", manifestMoveLabel: "move" };
const assign = (patch: Partial<Parameters<typeof buildComposerCommands>[0]>) =>
  buildComposerCommands({ ...base, ...patch }).find(({ id }) => id === ASSIGN_COMMAND_ID);

it("regression: /assign is listed only where a host names the agents, and needs no workspace", () => {
  expect(assign({})).toBeUndefined();
  const command = assign({ agents: [{ value: "CMO" }] })!;
  expect(command.availability).toEqual({ ok: true });
  expect(command.spoken).toBe(true);
  expect(command.args[0]).toMatchObject({ required: true, rest: true, choices: [{ value: "CMO" }] });
});

it("regression: the example never names an agent that is not one agent", () => {
  expect(assign({ agents: [{ value: "Ada", hidden: true }, { value: "Ada (Reach)" }] })!.example).toBe("/assign Ada (Reach)");
});

it("says why it cannot assign", () => {
  expect(assign({ agents: [{ value: "CMO" }], unavailable: { [ASSIGN_COMMAND_ID]: "a draft" } })!.availability).toEqual({ ok: false, reason: "a draft" });
});
