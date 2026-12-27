/** A stored delta's live card carries the run's standards ledger (D8 §2.5 item 2) against the current registry; a partial record carries none. */
import { describe, expect, it, vi } from "vitest";

// The same harness stubs as `runDeltaProgress.test.ts`: `runDeltaRecords` reaches the editor's Git extension.
vi.mock("vscode", () => ({ workspace: { workspaceFolders: [] }, l10n: { t: (m: string) => m } }));
vi.mock("../git/gitChanges", () => ({
  refreshPendingChanges: () => undefined,
  detectPendingChanges: async () => ({ total: 0, repos: [] }),
}));
vi.mock("./folderWorkingSet", () => ({
  listWorkingSet: async () => [],
  workingSetStatus: async () => "clean",
}));

import { ENGINEERING_STANDARDS } from "@builderforce/agent-tools";
import type { RunDelta } from "@builderforce/agent-tools/run-delta";
import { cardOf, type StoredRunDelta } from "./runDeltaRecords";

const measured = {
  runId: "r1", headline: "same", digest: "d-r1", blocking: [],
  summary: { verdict: "same", clauses: [], unchanged: [], notMeasured: [] },
  blastRadius: { score: 1, band: "low", formula: "v1", reasons: [] },
  impact: { changedFiles: ["src/a.ts"] },
  dimensions: [{ id: "security", verdict: "same", reasons: [], metrics: [], measuredBy: [], findings: [] }],
} as unknown as RunDelta;

const stored = (delta: RunDelta): StoredRunDelta => ({
  value: { runId: "r1", repository: "x", changeSetId: "changeset:r1:k", chatId: 7, mode: "interactive", delta, computedMs: 1 },
  local: { kind: "local", runId: "r1", chatId: 7, root: "/repo", repo: "/repo" },
} as StoredRunDelta);

describe("cardOf standards ledger", () => {
  it("carries one row per registry standard; with no reviewer answer a reviewed standard is pending, never passing", () => {
    const rows = cardOf(stored(measured)).standards ?? [];
    expect(rows.map((r) => r.id)).toEqual(ENGINEERING_STANDARDS.map((s) => s.id));
    const reviewed = ENGINEERING_STANDARDS.filter((s) => s.decidedBy.kind === "review").map((s) => s.id);
    expect(reviewed.length).toBeGreaterThan(0);
    for (const id of reviewed) expect(rows.find((r) => r.id === id)?.verdict).toBe("pending");
    // No UI file changed: the UI standards do not apply.
    expect(rows.find((r) => r.id === "i18n")?.verdict).toBe("n/a");
  });

  it("regression: a stored delta without the measured shape yields its card with no ledger instead of failing the read", () => {
    const card = cardOf(stored({} as RunDelta));
    expect(card.runId).toBe("r1");
    expect(card).not.toHaveProperty("standards");
  });
});
