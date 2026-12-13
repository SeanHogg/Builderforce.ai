import { describe, expect, it } from "vitest";
import type { ViewSpec } from "@builderforce/agent-tools/knowledge";
import { ViewBroker } from "./viewBroker";

const spec: ViewSpec = { title: "T", view: "map", pieces: [] };

describe("ViewBroker applied errors", () => {
  it("regression: a confirmation that carries an error rejects the ask with that error, not the timeout text", async () => {
    const broker = new ViewBroker(60_000);
    const asked = broker.expect({ spec, requestId: "view-1" });
    broker.applied({ requestId: "view-1", title: "T", drawn: 0, missing: [], error: "No graph yet" });
    await expect(asked).rejects.toThrow("The visualizer could not show the view: No graph yet");
  });

  it("resolves a confirmation without an error as before", async () => {
    const broker = new ViewBroker(60_000);
    const asked = broker.expect({ spec, requestId: "view-2" });
    broker.applied({ requestId: "view-2", title: "T", drawn: 2, missing: [] });
    await expect(asked).resolves.toMatchObject({ drawn: 2 });
  });
});
