// @vitest-environment jsdom
/** What agents do is saved where a host keeps it: the controls start the workforce and hand out single tasks, nothing more. */
import { describe, expect, it } from "vitest";
import { createWorldStore } from "./state.js";
import { mountWorkforceControls, type WorkforceControlOptions } from "./workforceControls.js";

/** The roles the removed growth brief was drawn for. */
const ROLES = ["supervisor", "researcher", "writer", "sales", "librarian"];
const ORG = {
  name: "Team", autonomy: "supervised" as const, budget: {}, departments: [],
  agents: ROLES.map((role, index) => ({ id: role, role, tools: [], triggers: [], lead: false, executive: index === 0 })),
};

function mount(actions: WorkforceControlOptions["actions"]) {
  const parent = document.createElement("div");
  const store = createWorldStore({ history: () => [], subscribe: () => () => undefined }, ORG);
  const controls = mountWorkforceControls(parent, { store, schedule: (render) => render(), ...(actions ? { actions } : {}) });
  return { parent, destroy: () => controls.destroy() };
}

describe("the controls of a whole team", () => {
  it("regression: offer no form that merges what each agent does into one unsaved task", () => {
    const { parent, destroy } = mount({ assign: () => undefined, kickoff: () => undefined });
    expect(parent.querySelector("textarea")).toBeNull();
    expect(parent.querySelector(".bfw-start")).not.toBeNull();
    expect(parent.querySelector(".bfw-assign")).not.toBeNull();
    destroy();
  });

  it("offer no task box when no task can be handed out", () => {
    const { parent, destroy } = mount({ kickoff: () => undefined });
    expect(parent.querySelector(".bfw-assign")).toBeNull();
    destroy();
  });
});
