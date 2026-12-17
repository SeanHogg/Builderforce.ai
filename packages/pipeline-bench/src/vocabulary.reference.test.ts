/** A vocabulary with a reference surface is recorded from that surface alone; its other surfaces replay it (spec §4 Modes). */

import { describe, expect, it } from "vitest";
import { benchPrompt } from "./benchRun.test-util.js";
import type { SurfaceProfile } from "./consistency.js";
import shippedProfileJson from "./surfaceProfile.json";
import { recordingPlan, vocabularyOf } from "./vocabulary.js";

const row = (vocabulary?: string) => ({ ownOperations: [], allowedHelpers: [], ...(vocabulary ? { vocabulary } : {}) });
const profile: Pick<SurfaceProfile, "surfaces" | "reference"> = {
  surfaces: { vscode: row(), cloud: row(), "on-prem": row(), workforce: row("workforce") },
  reference: { canonical: "vscode" },
};
const known = ["vscode", "cloud", "on-prem", "workforce"];
const readOnly = [benchPrompt({ id: "read-only", surfaces: ["vscode", "cloud", "on-prem", "workforce"] })];

describe("recordingPlan with a reference surface", () => {
  it("regression: the reference selected alone replaces its vocabulary's cassette, recorded by the reference only", () => {
    expect(recordingPlan(readOnly, known, ["vscode"], profile)).toEqual({
      replace: [{ promptId: "read-only", vocabulary: "canonical", surfaces: ["vscode"] }], partial: [],
    });
  });

  it("regression: the reference selected with another surface of its vocabulary is refused, naming the replaying surface", () => {
    const plan = recordingPlan(readOnly, known, ["vscode", "cloud"], profile);
    expect(plan.replace).toEqual([]);
    expect(plan.partial).toEqual(["read-only (canonical vocabulary): recorded from the reference surface vscode alone; deselect cloud, which replays it"]);
  });

  it("regression: a surface that replays the reference, selected alone, is refused", () => {
    const plan = recordingPlan(readOnly, known, ["on-prem"], profile);
    expect(plan.replace).toEqual([]);
    expect(plan.partial).toEqual(["read-only (canonical vocabulary): recorded from the reference surface vscode alone; deselect on-prem, which replays it"]);
  });

  it("regression: several replaying surfaces are named together in one refusal line", () => {
    expect(recordingPlan(readOnly, known, ["vscode", "cloud", "on-prem"], profile).partial).toEqual([
      "read-only (canonical vocabulary): recorded from the reference surface vscode alone; deselect cloud, on-prem, which replay it",
    ]);
  });

  it("regression: a vocabulary with no reference keeps the all-members rule", () => {
    expect(recordingPlan(readOnly, known, ["workforce"], profile)).toEqual({
      replace: [{ promptId: "read-only", vocabulary: "workforce", surfaces: ["workforce"] }], partial: [],
    });
    const twoWorkforce = { ...profile, surfaces: { ...profile.surfaces, "workforce-2": row("workforce") } };
    const prompts = [benchPrompt({ id: "read-only", surfaces: ["workforce", "workforce-2"] })];
    expect(recordingPlan(prompts, [...known, "workforce-2"], ["workforce"], twoWorkforce).partial).toEqual([
      "read-only (workforce vocabulary): selected workforce, not workforce-2",
    ]);
  });

  it("regression: a prompt the reference does not run falls back to the all-members rule", () => {
    const noVscode = [benchPrompt({ id: "cloud-only", surfaces: ["cloud", "on-prem"] })];
    expect(recordingPlan(noVscode, known, ["cloud", "on-prem"], profile)).toEqual({
      replace: [{ promptId: "cloud-only", vocabulary: "canonical", surfaces: ["cloud", "on-prem"] }], partial: [],
    });
    expect(recordingPlan(noVscode, known, ["cloud"], profile).partial).toEqual(["cloud-only (canonical vocabulary): selected cloud, not on-prem"]);
  });

  it("regression: the shipped profile records the canonical vocabulary from the VSIX and the workforce with no reference", () => {
    expect((shippedProfileJson as SurfaceProfile).reference).toEqual({ canonical: "vscode" });
  });

  it("regression: every shipped reference names a known surface of that same vocabulary, so a typo never falls back silently", () => {
    const shipped = shippedProfileJson as SurfaceProfile;
    for (const [vocabulary, surface] of Object.entries(shipped.reference ?? {})) {
      expect(Object.keys(shipped.surfaces)).toContain(surface);
      expect(vocabularyOf(surface, shipped)).toBe(vocabulary);
    }
  });
});
