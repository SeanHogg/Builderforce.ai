import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SessionEntry } from "../../config/sessions.js";
import { resolveExistingTranscript } from "./session-existing-transcript.js";

let dir = "";

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "builderforce-existing-transcript-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function resolve(entry: Partial<SessionEntry>) {
  return resolveExistingTranscript({
    entry: entry as SessionEntry,
    storePath: path.join(dir, "sessions.json"),
    agentId: "main",
  });
}

describe("resolveExistingTranscript", () => {
  it("finds the transcript of a session id beside the store", () => {
    const file = path.join(dir, "sess-1.jsonl");
    fs.writeFileSync(file, "");
    expect(resolve({ sessionId: "sess-1" })).toBe(file);
  });

  it("uses the session file when the entry has no session id", () => {
    const file = path.join(dir, "legacy.jsonl");
    fs.writeFileSync(file, "");
    expect(resolve({ sessionFile: ` ${file} ` })).toBe(file);
  });

  it("is undefined when nothing exists on disk", () => {
    expect(resolve({ sessionId: "missing" })).toBeUndefined();
    expect(resolve({ sessionFile: path.join(dir, "missing.jsonl") })).toBeUndefined();
    expect(resolve({})).toBeUndefined();
  });
});
