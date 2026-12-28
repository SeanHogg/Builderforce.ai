import { expect, it } from "vitest";
import { minhashSignature, nearSignature } from "./minhash.js";

it("streams the same shingles as the materialized distinct signature", () => {
  for (const tokens of [[], ["x"], Array(12).fill("x"), ["a b", "", "π", "😃", "c", "d", "e"]]) {
    expect(minhashSignature(tokens)).toEqual(nearSignature(tokens).signature);
  }
});
