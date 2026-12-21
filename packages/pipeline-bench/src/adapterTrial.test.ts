import { describe, expect, it } from "vitest";
import { compareAdapters, gradedRunner, heldOut, referenceRunner } from "./adapterTrial.js";

const train = JSON.stringify({ prompt: "train me", completion: "ok", runId: "1" });
const test = JSON.stringify({ instruction: "fix", input: "file", output: "secret" });
const tasks = heldOut(train, test);
const first = { model: "current", prompt: "fix\nContext: file", effort: "low", seed: 1 } as const;
const result = { solved: true, outputTokens: 4, toolCalls: 2 };

describe("adapter trial", () => {
  it("blocks duplicate prompts and run leakage before inference", () => {
    expect(() => heldOut(train, test + "\n" + test)).toThrow(/Overlapping/);
    expect(() => heldOut(train, train.replace("train me", "train   me").replace("1", "2"))).toThrow(/Overlapping/);
    expect(() => heldOut(train, train.replace("train me", "other"))).toThrow(/Overlapping/);
    expect(() => heldOut(train, "{}")).toThrow(/Expected/);
    expect(() => heldOut("", test)).toThrow(/Empty/);
  });

  it("pairs attempts and compares efficiency only on commonly solved tasks", async () => {
    const logs = [];
    for (const effort of ["low", "high", "xhigh"]) {
      for (const seed of [1, 2, 3]) {
        for (const model of ["current", "trial"]) {
          for (const prompt of [first.prompt, "other"]) {
            logs.push(JSON.stringify({ model, prompt, effort, seed, solved: model === "current"
              || (prompt === first.prompt && seed === 2), outputTokens: prompt === "other" ? 100 : seed, toolCalls: seed }));
          }
        }
      }
    }
    const report = await compareAdapters([...tasks, { prompt: "other", expected: "x" }],
      "current", "trial", gradedRunner(logs.join("\n")));
    expect(report.results.map(r => r.effort)).toEqual(["low", "high", "xhigh"]);
    for (const row of report.results) {
      expect(row.sharedTasks).toBe(1);
      expect(row.current).toMatchObject({ avgAt3: 1, tokensPerSharedSuccess: 2, sharedSuccesses: 3 });
      expect(row.candidate).toMatchObject({ avgAt3: 1 / 6, callsPerSharedSuccess: 2, sharedSuccesses: 1 });
    }
  });

  it("rejects incomplete, duplicate or invalid graded attempts", async () => {
    const line = JSON.stringify({ ...first, ...result });
    expect(() => gradedRunner(line + "\n" + line)).toThrow(/Duplicate/);
    expect(() => gradedRunner(JSON.stringify({ ...result, toolCalls: -1 }))).toThrow(/metrics/);
    await expect(compareAdapters(tasks, "current", "trial", gradedRunner(line))).rejects.toThrow(/Missing/);
    await expect(compareAdapters(tasks, "current", "current", gradedRunner(line))).rejects.toThrow(/distinct/);
  });

  it("keeps references local, checks identity and counts truncation as a miss", async () => {
    const runner = referenceRunner("http://localhost", async (_, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body.messages).toEqual([{ role: "user", content: first.prompt }]);
      expect(body.chat_template_kwargs.reasoning_effort).toBe("low");
      expect(init?.body).not.toContain("secret");
      return Response.json({ model: "current", usage: { completion_tokens: 9 },
        choices: [{ finish_reason: "length", message: { content: "secret" } }] });
    });
    expect(await runner(first, "secret")).toEqual({ solved: false, outputTokens: 9, toolCalls: 0 });
    await expect(runner({ ...first, model: "trial" }, "secret")).rejects.toThrow(/Unexpected/);
  });

  it("leaves efficiency undefined when no task is solved by both", async () => {
    const report = await compareAdapters(tasks, "a", "b", async () => ({ ...result, solved: false }));
    expect(report.results[0]?.candidate.tokensPerSharedSuccess).toBeNull();
  });
});
