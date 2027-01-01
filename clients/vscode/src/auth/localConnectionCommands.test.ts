import { expect, it, vi } from "vitest";

const registered = vi.hoisted(() => new Map<string, () => Promise<void>>());
vi.mock("vscode", () => ({
  commands: { registerCommand: (id: string, run: () => Promise<void>) => { registered.set(id, run); return { dispose() {} }; } },
  Disposable: { from: () => ({ dispose() {} }) },
}));
vi.mock("./connectionsPlace", () => ({ openAgentTerminal: vi.fn() }));

import { openAgentTerminal } from "./connectionsPlace";
import { openKimiLogin, registerConnectionCommands } from "./localConnectionCommands";

it("regression: every connection command opens the Connections page, which asks nobody to sign in first", async () => {
  const open = vi.fn(async () => undefined);
  registerConnectionCommands(open);
  for (const id of ["builderforce.manageByoConnections", "builderforce.addApiKey", "builderforce.removeApiKey"]) await registered.get(id)!();
  expect(open).toHaveBeenCalledTimes(3);
});

it("the Kimi login runs Kimi's own sign-in", () => {
  openKimiLogin();
  expect(openAgentTerminal).toHaveBeenCalledWith(expect.objectContaining({ detectBin: "kimi", signInArgs: ["login"] }));
});
