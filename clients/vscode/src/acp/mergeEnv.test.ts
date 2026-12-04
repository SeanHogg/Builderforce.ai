import { describe, expect, it } from "vitest";
import { mergeEnv } from "./mergeEnv";

describe("mergeEnv", () => {
  it("lays the agent's variables over the inherited ones", () => {
    expect(mergeEnv({ A: "1", B: "2" }, { B: "3", C: "4" }, "linux")).toEqual({ A: "1", B: "3", C: "4" });
  });

  it("on Windows, lets Path replace PATH so one key survives", () => {
    const merged = mergeEnv({ PATH: "C:\\old", HOME: "x" }, { Path: "C:\\new" }, "win32");
    expect(Object.keys(merged).filter((k) => k.toUpperCase() === "PATH")).toEqual(["Path"]);
    expect(merged.Path).toBe("C:\\new");
  });

  it("on POSIX, keeps names that differ only in case as two variables", () => {
    expect(Object.keys(mergeEnv({ PATH: "/a" }, { Path: "/b" }, "linux")).sort()).toEqual(["PATH", "Path"]);
  });
});
