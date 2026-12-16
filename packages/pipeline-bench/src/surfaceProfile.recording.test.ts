/**
 * The shipped profile's `recording` declarations match what each surface's driver stamps through the kit (pipeline-bench §4):
 * the event-stream surfaces `events`, the browser worker's dispatcher fallback `dispatcher` (declared, never the default), and
 * the cloud's audit-row read-back `auditRows`, which the kit leaves unstamped and the check therefore skips.
 */
import { describe, expect, it } from "vitest";
import type { BenchPrompt, BenchRun } from "./contract.js";
import { recordingFindings, type SurfaceProfile } from "./consistency.js";
import { benchRecorder } from "./driverKit.js";
import shippedProfileJson from "./surfaceProfile.json";

/** The shipped profile, read as its type: a JSON import widens `recording` to a string. */
const shippedProfile = shippedProfileJson as SurfaceProfile;
const PROMPT: BenchPrompt = { id: "read-only", prompt: "List the files.", fixture: "basic", surfaces: "all", accept: {}, expect: {} };

/** One run of `surface` recorded the way its driver records: through the event seam, the dispatcher fallback, or the read-back. */
function runOf(surface: string, how: "events" | "dispatcher" | "readBack"): BenchRun {
  const recorder = benchRecorder(surface, PROMPT);
  if (how === "events") recorder.laneEvents(undefined);
  else if (how === "dispatcher") recorder.wrapTool("list_files", () => "files");
  else recorder.tool("list_files", false);
  return recorder.finish({ outcomeText: "" });
}

describe("the shipped profile's recording declarations", () => {
  it("regression: every surface declares its recording explicitly, the browser worker `dispatcher` and the cloud `auditRows`", () => {
    const declared = Object.fromEntries(Object.entries(shippedProfile.surfaces).map(([surface, row]) => [surface, row.recording]));
    expect(declared).toEqual({
      vscode: "events", rovr: "events", canvas: "events", "on-prem": "events", workforce: "events",
      cloud: "auditRows", "browser-worker": "dispatcher",
    });
  });

  it("regression: what each driver stamps raises no recording finding against the shipped profile; the unstamped cloud is skipped", () => {
    const runs = [
      ...["vscode", "rovr", "canvas", "on-prem", "workforce"].map((surface) => runOf(surface, "events")),
      runOf("browser-worker", "dispatcher"),
      runOf("cloud", "readBack"),
    ];
    expect(runs.find((run) => run.surface === "cloud")).not.toHaveProperty("recording");
    expect(recordingFindings(runs, shippedProfile)).toEqual([]);
  });

  it("regression: a browser-worker run stamped `events` would be a finding, so its row never relies on the default", () => {
    expect(recordingFindings([runOf("browser-worker", "events")], shippedProfile)).toEqual([
      expect.objectContaining({ surface: "browser-worker", field: "recording", expected: "dispatcher", actual: "events" }),
    ]);
  });
});
