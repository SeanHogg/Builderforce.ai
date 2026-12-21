import { expect, it } from "vitest";
import { comparablePath, consistencyRules, ownerOf, type SurfaceProfile } from "./consistency.js";
import surfaceProfile from "./surfaceProfile.json";
import owners from "./stepOwners.json";
import { benchPrompt, benchRun, span } from "./benchRun.test-util.js";
import { fingerprint, stagePath } from "./fingerprint.js";

it("regression: child scheduling never changes the path and every child stage stays visible", () => {
  const child = (runId: string, time: number, stage: "start" | "dispatch") =>
    ({ ...span(stage, undefined, 1, time), parentRunId: "parent", runId, depth: 1 });
  const owner = span("kernel", "model_request", 1, 2);
  const serial = [owner, child("a", 3, "start"), child("a", 4, "dispatch"), child("b", 5, "start")];
  const concurrent = [child("x", 1, "start"), owner, child("y", 3, "start"), child("y", 4, "dispatch")];
  const expected = stagePath(serial);
  expect(stagePath(concurrent)).toEqual(expected);
  expect(expected).toHaveLength(4);
  expect(expected.filter(step => step.endsWith("/start"))).toHaveLength(2);
  expect(stagePath(concurrent.slice(0, -1))).not.toEqual(expected);
});

it("regression: child paths enforce the same registered owners and host boundaries", () => {
  const rules = consistencyRules(surfaceProfile as SurfaceProfile, owners);
  const fp = fingerprint(benchPrompt(), benchRun({ surface: "vscode" }));
  fp.path = ["child:0/surface:host_policy_gates", "child:0/surface", "child:0/route", "child:1/route"];
  expect(comparablePath(fp, rules)).toEqual(fp.path.slice(1));
  expect(ownerOf("child:1/route", rules)).toBe(ownerOf("route", rules));
  expect(ownerOf("child:0/surface:host_policy_gates", rules)).toBe(ownerOf("surface:host_policy_gates", rules));
});
