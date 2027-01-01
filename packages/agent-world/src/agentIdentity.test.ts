import { describe, expect, it } from "vitest";
import {
  AGENT_AREAS, AGENT_COLOUR_SLOTS, AGENT_PALETTE_SIZE, BUILTIN_AGENT_AREAS,
  agentAreaOf, agentColourCss, agentColourIndex, agentColourSlot, agentColourToken, builtinAgentInSeat,
} from "./agentIdentity";

describe("the built-in agents' areas", () => {
  it("gives all 17 an area, and every area one lead that stands first", () => {
    expect(new Set(BUILTIN_AGENT_AREAS.map(({ kind }) => kind)).size).toBe(17);
    for (const area of AGENT_AREAS) {
      const agents = BUILTIN_AGENT_AREAS.filter((agent) => agent.area === area);
      expect(agents.map(({ lead }) => lead === true)).toEqual(agents.map((_, index) => index === 0));
    }
  });

  it("knows an agent by its workspace row, its seat and its kind", () => {
    for (const ref of ["cfo-t12", "seat:finance", "cfo"]) expect(agentAreaOf(ref)).toBe("measure");
    expect(agentAreaOf("product-manager-t3")).toBe("idea");
    expect(builtinAgentInSeat("CMO")?.area).toBe("reach");
    expect(agentAreaOf("manifest:seo")).toBeUndefined();
  });
});

describe("the colour rule", () => {
  it("regression: agents of one area share its colour, not a hash of their ids", () => {
    expect(agentColourToken("cto-t1")).toBe("--stage-make");
    expect(agentColourToken("validator-t99")).toBe("--stage-make");
    expect(agentColourToken({ id: "run-7", agentRef: "cmo-t1" })).toBe("--stage-reach");
    expect(agentColourToken({ id: "pricing", area: "run" })).toBe("--stage-run");
  });

  it("keeps a palette colour for an agent whose area nobody knows", () => {
    expect(agentColourSlot("sub-agent-4")).toBe(agentColourIndex("sub-agent-4"));
    expect(agentColourSlot("sub-agent-4")).toBeLessThan(AGENT_PALETTE_SIZE);
  });

  it("has a slot for every palette colour and area, as a token with a literal behind it", () => {
    expect(AGENT_COLOUR_SLOTS).toHaveLength(AGENT_PALETTE_SIZE + AGENT_AREAS.length);
    expect(agentColourCss("cfo")).toMatch(/^var\(--stage-measure, #[0-9a-f]{6}\)$/);
  });
});
