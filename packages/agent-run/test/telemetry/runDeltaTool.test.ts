import { expect, it } from "vitest";
import type { RunDelta } from "@builderforce/agent-tools/run-delta";
import { registryOf } from "../../src/runCatalog.js";
import { staticFileDelta } from "@builderforce/agent-tools/run-delta";
import { openRun, type ModelRequest } from "../../src/index.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";
import { toolOutputCap } from "@builderforce/tool-output-policy";

it("dispatches the full static comparison with resolved and introduced findings", async () => {
  const registry = registryOf({} as never);
  const files = [
    { path: "src/old.ts", before: "const x = fs.readFileSync('a');", after: null },
    { path: "src/new.ts", before: null, after: "for (const url of urls) { await fetch(url); }" },
    { path: "src/same.ts", before: "", after: "" },
  ];
  const dispatch = (granted: boolean, offset?: number) => registry.dispatch("analyze_run_delta", { files, offset }, {
    caps: { capabilities: new Set(granted ? ["source.compare"] : []) },
  } as never);
  expect((await dispatch(false)).data.ok).toBe(false);
  const { data } = await dispatch(true);
  expect(data).toMatchObject({ ok: true, scope: "static" });
  let json = "";
  let next: number | null = 0;
  do {
    const page = (await dispatch(true, next)).data;
    expect(JSON.stringify(page).length).toBeLessThanOrEqual(toolOutputCap("analyze_run_delta"));
    expect(page.offset).toBe(json.length);
    json += page.json;
    next = page.nextOffset as number | null;
  } while (next !== null);
  const delta = JSON.parse(json).delta as RunDelta;
  expect(delta).toEqual(await staticFileDelta(files));
  expect(delta.impact.changedFiles).toEqual(["src/new.ts", "src/old.ts"]);
  expect(delta.dimensions.length).toBeGreaterThan(1);
  const findings = delta.dimensions.flatMap(d => d.findings);
  expect(findings).toContainEqual(expect.objectContaining({ ruleId: "sync-io", lineage: "resolved" }));
  expect(findings).toContainEqual(expect.objectContaining({ ruleId: "io-in-loop", lineage: "introduced" }));
  expect((await dispatch(true)).data).toEqual(data);
}, 30000);

it("binds the tool during a turn and keeps parser estimates alongside the comparison", async () => {
  const requests: ModelRequest[] = [];
  const files = [{ path: "src/list.ts", before: "const x = [];", after: "const x = items.map(item => item.id);" }];
  await openRun({
    task: TEST_TASK, policy: TEST_POLICY,
    ports: {
      model: { complete: async request => {
        requests.push(request);
        if (requests.length > 1) return { content: "Checked." };
        return { content: "", toolCalls: [{
          id: "delta", name: "analyze_run_delta", arguments: JSON.stringify({ files, includeSourcePerformance: true }),
        }] };
      } },
      capabilities: { capabilities: new Set(["source.compare"]) },
      store: { load: () => undefined, save: () => undefined },
      events: { emit: () => undefined },
      human: { ask: async () => ({ kind: "paused" }) },
      context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    },
  });
  const reply = requests[1]!.messages.find(m => m.role === "tool" && (m as { toolCallId?: string }).toolCallId === "delta");
  expect(JSON.parse(String(reply?.content))).toMatchObject({
    ok: true,
    delta: { impact: { changedFiles: ["src/list.ts"] } },
    sourcePerformance: [{ engine: "babel", status: "review", added: [{ rule: "materialization" }] }],
  });
}, 30000);
