/** The channel model port sends the temperature the model policy decided (pipeline-bench D4), never one of its own. */
import { describe, expect, it } from "vitest";
import { samplingFor } from "@builderforce/agent-run";
import { channelSampling } from "./channelModel.js";

describe("channelSampling", () => {
  it("regression: the channel stream options carry the turn's decided temperature from the role table", () => {
    expect(channelSampling({ sampling: samplingFor("plan") })).toEqual({ temperature: 0 });
    expect(channelSampling({ sampling: samplingFor("code") })).toEqual({ temperature: 0.2 });
  });

  it("sends no temperature when the turn decided none (no sampling, or a topP-only override)", () => {
    expect(channelSampling({})).toEqual({});
    expect(channelSampling({ sampling: { topP: 0.9 } })).toEqual({});
  });
});
