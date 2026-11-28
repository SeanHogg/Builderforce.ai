import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveSessionFilePath } from "./paths.js";

const STATE = path.resolve(os.tmpdir(), "bf-sessions-contain");
const MAIN = path.join(STATE, "agents", "main", "sessions");
const WORK = path.join(STATE, "agents", "work", "sessions");

describe("resolveSessionFilePath containment", () => {
  it("regression: a session file inside the sessions directory resolves", () => {
    expect(resolveSessionFilePath("s1", { sessionFile: "s1.jsonl" }, { sessionsDir: MAIN })).toBe(path.join(MAIN, "s1.jsonl"));
    expect(resolveSessionFilePath("s1", { sessionFile: path.join(MAIN, "s1.jsonl") }, { sessionsDir: MAIN })).toBe(path.join(MAIN, "s1.jsonl"));
  });

  it("regression: the sessions directory itself is not a session file", () => {
    expect(() => resolveSessionFilePath("s1", { sessionFile: MAIN }, { sessionsDir: MAIN })).toThrow(/within sessions directory/);
  });

  it("regression: a ../ escape is refused", () => {
    expect(() => resolveSessionFilePath("s1", { sessionFile: "../x.jsonl" }, { sessionsDir: MAIN })).toThrow(/within sessions directory/);
    expect(() => resolveSessionFilePath("s1", { sessionFile: path.join(MAIN, "..", "x.jsonl") }, { sessionsDir: MAIN })).toThrow(
      /within sessions directory/,
    );
  });

  it("regression: a sibling agent's sessions directory is accepted only for that agent, and a prefix-sibling (sessions vs sessionsc) never", () => {
    const sibling = path.join(WORK, "a.jsonl");
    expect(resolveSessionFilePath("s1", { sessionFile: sibling }, { sessionsDir: MAIN, agentId: "work" })).toBe(sibling);
    const prefixSibling = path.join(STATE, "agents", "work", "sessionsc", "a.jsonl");
    expect(() => resolveSessionFilePath("s1", { sessionFile: prefixSibling }, { sessionsDir: MAIN, agentId: "work" })).toThrow(
      /within sessions directory/,
    );
  });
});
