import { describe, expect, it } from "vitest";
import { answerInterruption, createRelayModelTransport } from "./relayModelTransport.js";

const answer = (finish: string, completion: number, maxTokens?: number) => ({
  model: "m",
  choices: [{ finish_reason: finish, message: { content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "write", arguments: '{"content":"cut' } }] } }],
  usage: { prompt_tokens: 10, completion_tokens: completion },
  ...(maxTokens ? { _builderforce: { maxTokens } } : {}),
});

describe("answerInterruption (the shared agent-loop reading)", () => {
  it("regression: completion tokens at the gateway's ceiling are truncated even when the vendor said `tool_calls`", () => {
    const a = answer("tool_calls", 3_200, 3_200);
    expect(answerInterruption(a, a.choices[0]!)).toBe("truncated");
  });

  it("regression: every vendor spelling of the ceiling is truncated, not only `length`", () => {
    for (const finish of ["length", "max_tokens", "MAX_TOKENS", "model_length", "output_limit"]) {
      const a = answer(finish, 5);
      expect(answerInterruption(a, a.choices[0]!)).toBe("truncated");
    }
  });

  it("regression: a call the provider could not parse is a malformed-tool-call interruption", () => {
    const a = answer("MALFORMED_FUNCTION_CALL", 5);
    expect(answerInterruption(a, a.choices[0]!)).toBe("malformed-tool-call");
  });

  it("is not interrupted below the ceiling, at it on an explicit stop, or with no ceiling named", () => {
    const below = answer("tool_calls", 3_199, 3_200);
    expect(answerInterruption(below, below.choices[0]!)).toBeUndefined();
    const stopped = answer("stop", 3_200, 3_200);
    expect(answerInterruption(stopped, stopped.choices[0]!)).toBeUndefined();
    const unnamed = answer("tool_calls", 3_200);
    expect(answerInterruption(unnamed, unnamed.choices[0]!)).toBeUndefined();
  });

  it("regression: the transport hands the kernel the cut-off", async () => {
    const transport = createRelayModelTransport({ complete: async () => answer("tool_calls", 3_200, 3_200) });
    expect(await transport.complete({ messages: [] })).toMatchObject({ interrupted: "truncated" });
  });
});
