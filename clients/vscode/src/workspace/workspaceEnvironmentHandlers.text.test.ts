import { describe, expect, it, vi } from "vitest";
import { LauncherEnvironments } from "../composerCommands/launcherEnvironments";
import { handleEnvironmentMessage } from "./workspaceEnvironmentHandlers";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

describe("handleEnvironmentMessage wording", () => {
  it("regression: an unknown command is refused in the host's words, not a hard-coded English string", async () => {
    const registry = new LauncherEnvironments(0);
    registry.configure({ text: { gone: () => "", noService: () => "", needsService: () => "", untrusted: "", notACommand: "Kein Umgebungsbefehl." } });
    const env = { post: vi.fn(), respond: vi.fn() } as unknown as SurfaceHandlerEnv;
    await handleEnvironmentMessage({ type: "environments.command", id: "r", envId: "a", command: "rm -rf" } as unknown as BrainInbound, env, registry);
    expect(env.respond).toHaveBeenCalledWith("r", false, undefined, "Kein Umgebungsbefehl.");
  });
});
