import { describe, expect, it } from "vitest";
import { MEMORY_SESSION_DIR } from "@seanhogg/builderforce-memory/workspace";
import { KNOWLEDGE_DIRS, knowledgeMemoryFileName } from "./knowledge-notes.js";

describe("knowledge-notes paths", () => {
  it("regression: run notes live under the SHORT-TERM memory/session/ directory, taken from the workspace manifest", () => {
    expect(KNOWLEDGE_DIRS.memory).toBe(MEMORY_SESSION_DIR);
    expect(KNOWLEDGE_DIRS.memory).toBe("memory/session");
  });

  it("names the day file by ISO date", () => {
    expect(knowledgeMemoryFileName(new Date("2026-08-20T10:00:00Z"))).toBe("2026-08-20.md");
  });
});
