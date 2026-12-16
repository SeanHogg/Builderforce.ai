import { describe, expect, it } from "vitest";
import { SUITE_DIR } from "./benchSuiteRunner.js";
import { loadSuite } from "./suite.js";

const surfacesOf = (id: string) => loadSuite(SUITE_DIR).find((p) => p.id === id)!.surfaces;

describe("the shipped suite's surfaces", () => {
  it("regression: the edit prompts do not run on the workforce, which has no edit tool (a missing capability, not a path divergence)", () => {
    expect(surfacesOf("single-edit")).toEqual(["vscode", "cloud", "on-prem"]);
    expect(surfacesOf("multi-edit-test")).toEqual(["vscode", "on-prem"]);
  });

  it("regression: memory-recall runs on every surface with a memory port, the Brain surfaces included", () => {
    expect(surfacesOf("memory-recall")).toEqual(["vscode", "rovr", "canvas", "cloud", "workforce"]);
  });
});
