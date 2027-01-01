// @vitest-environment jsdom
/** A host that keeps what each agent does itself offers no one-off brief in front of the start button. */
import { describe, expect, it } from "vitest";
import { createWorldStore } from "./state.js";
import { mountWorkforceControls, type WorkforceControlOptions } from "./workforceControls.js";

const ORG = { name: "Team", autonomy: "supervised" as const, budget: {}, departments: [], agents: [{ id: "research", role: "research", tools: [], triggers: [], lead: false, executive: false }] };

function mount(options: Pick<WorkforceControlOptions, "growthBrief" | "actions">) {
  const parent = document.createElement("div");
  const store = createWorldStore({ history: () => [], subscribe: () => () => undefined }, ORG);
  const controls = mountWorkforceControls(parent, { store, schedule: (render) => render(), ...options });
  return { parent, destroy: () => controls.destroy() };
}

const assign = () => undefined;

describe("the one-off brief", () => {
  it("regression: is not drawn when the host saves what each agent does", () => {
    const { parent, destroy } = mount({ growthBrief: false, actions: { assign, kickoff: () => undefined } });
    expect(parent.querySelector(".bfw-brief")).toBeNull();
    expect(parent.querySelector(".bfw-start")).not.toBeNull();
    destroy();
  });

  it("is drawn for a host that hands out single tasks", () => {
    const { parent, destroy } = mount({ actions: { assign } });
    expect(parent.querySelector(".bfw-brief")).not.toBeNull();
    destroy();
  });

  it("is not drawn when no task can be handed out", () => {
    const { parent, destroy } = mount({ actions: { kickoff: () => undefined } });
    expect(parent.querySelector(".bfw-brief")).toBeNull();
    expect(parent.querySelector(".bfw-assign")).toBeNull();
    destroy();
  });
});
