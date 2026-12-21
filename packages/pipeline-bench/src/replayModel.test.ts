import { expect, it } from "vitest";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import { runBenchPrompt } from "./benchSuiteRunner.js";
import { memoryCassetteStore } from "./cassetteStore.js";

it("regression: the host sees the recorded model for its vocabulary before the first request", async () => {
  const prompt = benchPrompt();
  const store = memoryCassetteStore(["canonical", "alternate"].map(vocabulary => ({
    vocabulary, promptId: prompt.id, lane: "main", turn: "0", requestHashes: {},
    response: { model: vocabulary + "-model", text: "ok", toolCalls: [], finishReason: "stop" },
  })));
  let selected: string | undefined;
  await runBenchPrompt("host", { surface: "host", async start(_, model) {
    selected = model.pin;
    return benchRun();
  } }, prompt, { mode: "replay", vocabulary: "alternate" }, store);
  expect(selected).toBe("alternate-model");
});
