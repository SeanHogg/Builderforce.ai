import { describe, expect, it, vi } from "vitest";
import { builtInAgents } from "./localAgentCatalog";
import { mergeAgentDefinitions } from "./mergeAgentDefinitions";

const BUILT_INS = builtInAgents("builderforce");
const ids = (defs: readonly { id: string }[]): string[] => defs.map((d) => d.id);

describe("builtInAgents", () => {
  it("names the built-ins, the BuilderForce runtime launching `<acpCommand> acp`", () => {
    expect(ids(BUILT_INS)).toEqual(["builderforce", "claude-code", "codex", "kimi", "grok", "gemini"]);
    expect(builtInAgents("/opt/bf")[0]).toMatchObject({ detectBin: "/opt/bf", launch: { command: "/opt/bf", args: ["acp"] } });
    expect(BUILT_INS.find((d) => d.id === "gemini")?.launch).toEqual({ command: "gemini", args: ["--experimental-acp"] });
  });
});

describe("mergeAgentDefinitions", () => {
  it("returns the built-ins when the person registered none", () => {
    const log = vi.fn();
    expect(mergeAgentDefinitions(BUILT_INS, [], log)).toEqual(BUILT_INS);
    expect(mergeAgentDefinitions(BUILT_INS, undefined, log)).toEqual(BUILT_INS);
    expect(log).not.toHaveBeenCalled();
  });

  it("lets an entry with a built-in id override its label, command, args and env", () => {
    const merged = mergeAgentDefinitions(BUILT_INS, [
      { id: "codex", label: "My Codex", command: "/opt/codex-acp", args: ["--x"], env: { A: "1" } },
    ], vi.fn());
    expect(merged.find((d) => d.id === "codex")).toEqual({
      id: "codex", label: "My Codex", detectBin: "/opt/codex-acp", launch: { command: "/opt/codex-acp", args: ["--x"] }, env: { A: "1" },
    });
    expect(ids(merged)).toEqual(ids(BUILT_INS));
  });

  it("keeps a built-in's command and args when the override only sets its label or env", () => {
    const merged = mergeAgentDefinitions(BUILT_INS, [{ id: "kimi", label: "Kimi K2", env: { KIMI_REGION: "us" } }], vi.fn());
    expect(merged.find((d) => d.id === "kimi")).toEqual({
      id: "kimi", label: "Kimi K2", detectBin: "kimi", launch: { command: "kimi", args: ["acp"] }, env: { KIMI_REGION: "us" },
    });
  });

  it("drops the built-in's args when only the command is overridden", () => {
    const merged = mergeAgentDefinitions(BUILT_INS, [{ id: "gemini", command: "gemini-nightly" }], vi.fn());
    expect(merged.find((d) => d.id === "gemini")?.launch).toEqual({ command: "gemini-nightly", args: [] });
  });

  it("hides a built-in with enabled:false", () => {
    expect(ids(mergeAgentDefinitions(BUILT_INS, [{ id: "kimi", enabled: false }], vi.fn()))).toEqual(["builderforce", "claude-code", "codex", "grok", "gemini"]);
  });

  it("appends an agent the person registered", () => {
    const merged = mergeAgentDefinitions(BUILT_INS, [{ id: "my-agent", label: "Mine", command: "my-agent", args: ["serve"] }], vi.fn());
    expect(merged.at(-1)).toEqual({ id: "my-agent", label: "Mine", detectBin: "my-agent", launch: { command: "my-agent", args: ["serve"] }, env: {} });
  });

  it("labels a registered agent by its id when it names none", () => {
    expect(mergeAgentDefinitions([], [{ id: "x", command: "x" }], vi.fn())[0]?.label).toBe("x");
  });

  it("drops an invalid entry and logs why", () => {
    const log = vi.fn();
    const merged = mergeAgentDefinitions(BUILT_INS, [
      { command: "no-id" },
      { id: "bad id!", command: "x" },
      { id: "no-command" },
      { id: "bad-args", command: "x", args: "serve" },
      { id: "codex", env: { A: 1 } },
      "not an object",
      { id: "dup", command: "x" },
      { id: "dup", command: "y" },
    ], log);
    expect(ids(merged)).toEqual([...ids(BUILT_INS), "dup"]);
    expect(merged.find((d) => d.id === "dup")?.launch.command).toBe("x");
    expect(merged.find((d) => d.id === "codex")).toEqual(BUILT_INS.find((d) => d.id === "codex"));
    expect(log).toHaveBeenCalledTimes(7);
  });

  it("ignores a setting that is not an array, and logs it", () => {
    const log = vi.fn();
    expect(mergeAgentDefinitions(BUILT_INS, { id: "x" }, log)).toEqual(BUILT_INS);
    expect(log).toHaveBeenCalledOnce();
  });
});
