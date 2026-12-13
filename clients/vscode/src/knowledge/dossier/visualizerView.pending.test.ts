import { describe, expect, it } from "vitest";
import type { ViewSpec } from "@builderforce/agent-tools/knowledge";
import { ViewBroker } from "./viewBroker";
import { showView } from "./visualizerView";

const spec: ViewSpec = { title: "T", view: "map", pieces: [] };

describe("showView pending refs", () => {
  it("regression: passes the refs the view could not confirm through to the asker", async () => {
    const broker = new ViewBroker(60_000);
    const shown = showView({ broker, open: async (frame) => { broker.applied({ requestId: frame.requestId, title: "T", drawn: 1, missing: [], pending: ["src:ws::deep.ts"] }); } }, spec);
    await expect(shown).resolves.toEqual({ drawn: 1, missing: [], pending: ["src:ws::deep.ts"] });
  });

  it("omits pending when the view confirmed everything", async () => {
    const broker = new ViewBroker(60_000);
    const shown = showView({ broker, open: async (frame) => { broker.applied({ requestId: frame.requestId, title: "T", drawn: 2, missing: [] }); } }, spec);
    await expect(shown).resolves.toEqual({ drawn: 2, missing: [] });
  });
});
