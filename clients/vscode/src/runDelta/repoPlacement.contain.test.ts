import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { placeRepo } from "./repoPlacement";

const BASE = path.resolve(path.parse(process.cwd()).root, "bf-placement");
const at = (...parts: string[]): string => path.join(BASE, ...parts);

describe("placeRepo containment", () => {
  it("regression: a repository inside a folder is held by that folder", () => {
    expect(placeRepo(at("b", "app"), [at("b")])).toMatchObject({ add: "app/", strip: "" });
  });

  it("regression: the repository IS the folder (the root itself counts as inside)", () => {
    expect(placeRepo(at("b"), [at("b")])).toMatchObject({ add: "", strip: "" });
  });

  it("regression: a folder inside the repository strips its own prefix", () => {
    expect(placeRepo(at("b"), [at("b", "pkg")])).toMatchObject({ add: "", strip: "pkg/" });
  });

  it("regression: a ../ escape is no placement", () => {
    expect(placeRepo(path.join(at("b"), "..", "x"), [at("b")])).toBeUndefined();
  });

  it("regression: a prefix-sibling (b vs bc) is no placement either way", () => {
    expect(placeRepo(at("bc"), [at("b")])).toBeUndefined();
    expect(placeRepo(at("b"), [at("bc")])).toBeUndefined();
  });
});
