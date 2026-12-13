import { describe, expect, it, vi } from "vitest";

vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>()),
  servedModelsOf: (key: number) => (key === 7 ? ["vendor/served", "vendor/requested"] : []),
}));

import { ownerModelsOf } from "./childRunHost";
import { flowPickFields } from "@seanhogg/builderforce-brain-embedded";

describe("ownerModelsOf", () => {
  it("regression: under auto routing the reviewer excludes the model that actually served the writer", () => {
    // No requested model (auto routing): the served ones are all there is, and the reviewer's pick avoids them.
    const owners = ownerModelsOf(undefined, 7);
    expect(owners).toEqual(["vendor/served", "vendor/requested"]);
    expect(flowPickFields({ excludeOwnerModel: true }, {}, owners).excludeModels).toEqual(owners);
  });

  it("joins the requested model with the served ones, once each", () => {
    expect(ownerModelsOf("vendor/requested", 7)).toEqual(["vendor/requested", "vendor/served"]);
    expect(ownerModelsOf("a/b", 99)).toEqual(["a/b"]);
  });
});

describe("ownerModelsOf — code-writing clones", () => {
  it("regression: the models that served the owner's code-writing clone are excluded from the reviewer too", () => {
    // Key 7 stands in for the clone here: the stub serves two models for it, none for the unknown owner 99.
    expect(ownerModelsOf("a/b", 99, [7])).toEqual(["a/b", "vendor/served", "vendor/requested"]);
    expect(ownerModelsOf(undefined, 99, [98])).toEqual([]);
  });
});
