import { expect, it } from "vitest";
import { main } from "./cli.js";
import { ports } from "./cli.test-util.js";

it("gates performance without starting a model, spawning a suite or resetting output", async () => {
  const { p, runs } = ports(".", () => {});
  p.resetDir = () => { throw new Error("unexpected reset"); };
  expect(await main(["performance"], p)).toBe(0);
  const args = ["performance", "--input", "data.json"];
  for (const [sample, code] of [[{ size: 4, dbWrites: 2 }, 1], [{ size: 4 }, 2], [{ size: 4, dbWrites: 0 }, 0]] as const) {
    p.readJson = <T>() => ({ samples: [sample], limits: { dbWrites: { max: 0 } } }) as T;
    expect(await main(args, p)).toBe(code);
  }
  expect(runs).toEqual([]);
});

it("runs the same static and comparison checks as the runtime", async () => {
  const { p } = ports(".", () => {});
  const args = ["performance","--input","work.json"];
  p.readJson = <T>() => ({ source:"ids.map(id => rows.includes(id))" }) as T;
  expect(await main(args,p)).toBe(2);
  p.readJson = <T>() => ({ baseline:[{size:2,operations:3}],samples:[{size:2,operations:4}] }) as T;
  expect(await main(args,p)).toBe(1);
});

it("gates multilingual regressions and unknown languages",async () => {
  const { p } = ports(".", () => {});
  const args = ["performance","--input","fixture.json"];
  for (const [path,source,code] of [["f.py","for x in xs:\n    db.query(x)",2],["f.sql","SELECT id FROM users",0],["f.unknown","x",2]] as const) {
    p.readJson = <T>() => ({path,source}) as T;
    expect(await main(args,p)).toBe(code);
  }
},30000);
