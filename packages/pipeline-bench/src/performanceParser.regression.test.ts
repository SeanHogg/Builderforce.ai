import { expect, it } from "vitest";
import { performanceMain } from "./performanceMain.js";

// The exit code alone cannot tell "reviewed" from "not analyzed": both are 2.
it("regression: bench performance analyzes Python through the tree parser it binds", async () => {
  const logged: string[] = [];
  const code = await performanceMain(["--input", "work.json"], {
    cwd: ".",
    log: (line: string) => { logged.push(line); },
    readJson: <T>() => ({ path: "f.py", source: "for x in xs:\n    db.query(x)" }) as T,
  });
  expect(code).toBe(2);
  expect(JSON.parse(logged[0]!)).toMatchObject({ language: "python", status: "review", findings: [{ rule: "query-in-loop" }] });
}, 30000);
