import { createRng } from "@seanhogg/builderforce-memory/stats";
import { expect, it } from "vitest";
import { routingRandom } from "@builderforce/learned-routing";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import { runBenchPrompt } from "./benchSuiteRunner.js";
import { memoryCassetteStore } from "./cassetteStore.js";
import { consistencyRules, repeatPathFindings } from "./consistency.js";
import { fingerprint } from "./fingerprint.js";

it("regression: asynchronous bench work pins exploration while production randomness remains intact", async () => {
  const original = Math.random;
  const draws: number[] = [];
  const result = await runBenchPrompt("host", { surface: "host", async start() {
    draws.push(routingRandom());
    await Promise.resolve();
    draws.push(routingRandom());
    return benchRun();
  } }, benchPrompt(), { mode: "replay" }, memoryCassetteStore([]));
  expect(result.run.error).toBeUndefined();
  const expected = createRng(42);
  expect(draws).toEqual([expected(), expected()]);
  expect(Math.random).toBe(original);
});

it("regression: equal paths still expose different model routes across repeats", () => {
  const fp = (route: string) => fingerprint(benchPrompt(), benchRun({ turns: [{ role: "plan", route }] }));
  const rules = consistencyRules({ surfaces: {}, owners: {} }, { owners: {}, comparedHelpers: [] });
  expect(repeatPathFindings([fp("auto/a"), fp("auto/a")], rules)).toEqual([]);
  expect(repeatPathFindings([fp("auto/a"), fp("pin/b")], rules)).toMatchObject([{ field: "repeatRoute", detail: "repeat 1" }]);
});

it("regression: interleaved children keep their own route order", () => {
  const owner = { role: "plan", route: "pin/a" };
  const child = { lane: "child:0", role: "code", route: "pin/b" };
  const handoff = { ...child, route: "pin/c" };
  const routes = (...turns: typeof owner[]) => fingerprint(benchPrompt(), benchRun({ turns })).routes;
  expect(routes(owner, child, handoff)).toEqual(routes(child, owner, handoff));
  expect(routes(owner, child, handoff)).toEqual(routes(child, owner, child, handoff));
  expect(routes(owner, child, handoff)).not.toEqual(routes(owner, child, handoff, child));
  expect(routes(owner, child, handoff)).not.toEqual(routes(owner, handoff, child));
});
