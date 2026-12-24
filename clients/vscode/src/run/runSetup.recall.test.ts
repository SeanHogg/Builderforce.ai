import { describe, expect, it } from "vitest";
import type { RecallSource } from "@builderforce/agent-run";
import { runContextFields } from "./runSetup";

const INPUT = { serverChatId: null, request: "where is billing handled", memory: true } as const;

describe("runContextFields — the knowledge recall port (OWN-G010)", () => {
  it("regression: the editor run binds BrainRunRequest.recall from the host's recall port", () => {
    const recall: RecallSource = { recall: async () => [] };
    expect(runContextFields({ recall }, INPUT).recall).toBe(recall);
  });

  it("carries no recall key when the host binds none", () => {
    expect("recall" in runContextFields({}, INPUT)).toBe(false);
  });
});
