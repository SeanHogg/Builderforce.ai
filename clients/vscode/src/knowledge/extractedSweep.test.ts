import { beforeEach, describe, expect, it, vi } from "vitest";

const persistence = { formatNewer: false };
const sweepExtracted = vi.fn(async (..._args: unknown[]) => 0);
const manifestHashes = vi.fn(async (..._args: unknown[]) => new Set<string>(["retained"]));

vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({
  sweepExtracted: (...args: unknown[]) => sweepExtracted(...args),
  manifestHashes: (...args: unknown[]) => manifestHashes(...args),
  vacuumSpace: () => ({ ok: true, fileBytes: 0, freeBytes: 0, neededBytes: 0 }),
}));
vi.mock("./folderKnowledge", () => ({ folderKnowledge: () => ({ persistence }) }));

import { collectExtracted, idleCollectExtracted, vacuumCollected, type VacuumRunner } from "./extractedSweep";

const log = vi.fn();
const deps = (extra: Partial<Parameters<typeof collectExtracted>[0]> = {}) => ({ folderPath: "/w", log, ...extra });
const ran: VacuumRunner = vi.fn(async () => ({ ran: true as const }));

beforeEach(() => {
  vi.clearAllMocks();
  persistence.formatNewer = false;
  sweepExtracted.mockResolvedValue(0);
});

describe("collectExtracted", () => {
  it("regression: sweeps with the listed hashes and every manifest's retained hashes as the two keep-sets", async () => {
    sweepExtracted.mockResolvedValue(3);
    expect(await collectExtracted(deps({ listed: ["h1", "h2"] }))).toBe(3);
    expect(sweepExtracted).toHaveBeenCalledWith(persistence, { listed: ["h1", "h2"], retained: new Set(["retained"]) });
  });

  it("sweeps with no listed hashes when the caller has no plan (the manifests' retained hashes alone)", async () => {
    await collectExtracted(deps());
    expect(sweepExtracted).toHaveBeenCalledWith(persistence, { listed: [], retained: new Set(["retained"]) });
  });

  it("collects nothing while a review of the folder runs", async () => {
    expect(await collectExtracted(deps({ busy: () => true }))).toBe(0);
    expect(sweepExtracted).not.toHaveBeenCalled();
  });

  it("never writes a file of a newer format", async () => {
    persistence.formatNewer = true;
    expect(await collectExtracted(deps())).toBe(0);
    expect(sweepExtracted).not.toHaveBeenCalled();
  });

  it("logs a failed sweep and returns 0 instead of throwing", async () => {
    sweepExtracted.mockRejectedValueOnce(new Error("locked"));
    expect(await collectExtracted(deps())).toBe(0);
    expect(log).toHaveBeenCalledWith("extract cache sweep", expect.any(Error));
  });
});

describe("VACUUM after a sweep that deleted rows", () => {
  it("regression: the idle hook vacuums once after a sweep deleted rows, and not again until another sweep does", async () => {
    sweepExtracted.mockResolvedValueOnce(5);
    await idleCollectExtracted(deps({ folderPath: "/vac-a" }), ran);
    expect(ran).toHaveBeenCalledTimes(1);
    expect(ran).toHaveBeenCalledWith("/vac-a");
    await idleCollectExtracted(deps({ folderPath: "/vac-a" }), ran); // this sweep deleted nothing
    expect(ran).toHaveBeenCalledTimes(1);
  });

  it("regression: VACUUM goes to the injected runner (the worker), never to the folder's own connection on this thread", async () => {
    sweepExtracted.mockResolvedValueOnce(5);
    // `persistence` has no `vacuum` at all: a call on this thread would throw. The runner is the only way the statement runs.
    expect(persistence).not.toHaveProperty("vacuum");
    await idleCollectExtracted(deps({ folderPath: "/vac-thread" }), ran);
    expect(ran).toHaveBeenCalledTimes(1);
  });

  it("an earlier sweep after a review leaves the vacuum owed to the idle hook", async () => {
    sweepExtracted.mockResolvedValueOnce(2);
    await collectExtracted(deps({ folderPath: "/vac-b" }));
    expect(ran).not.toHaveBeenCalled(); // a review's sweep never vacuums
    expect(await vacuumCollected(deps({ folderPath: "/vac-b" }), ran)).toBe(true);
    expect(ran).toHaveBeenCalledTimes(1);
  });

  it("does not vacuum when nothing was deleted, or while a review runs (it stays owed)", async () => {
    expect(await vacuumCollected(deps({ folderPath: "/vac-c" }), ran)).toBe(false);
    sweepExtracted.mockResolvedValueOnce(1);
    await collectExtracted(deps({ folderPath: "/vac-d" }));
    expect(await vacuumCollected(deps({ folderPath: "/vac-d", busy: () => true }), ran)).toBe(false);
    expect(ran).not.toHaveBeenCalled();
    expect(await vacuumCollected(deps({ folderPath: "/vac-d" }), ran)).toBe(true);
  });

  it("regression: a low-disk skip is logged with its figures and the vacuum stays owed", async () => {
    sweepExtracted.mockResolvedValueOnce(1);
    await collectExtracted(deps({ folderPath: "/vac-low" }));
    const low: VacuumRunner = vi.fn(async () => ({
      ran: false as const, reason: "low-disk" as const,
      space: { ok: false, fileBytes: 4 * 1048576, freeBytes: 1048576, neededBytes: 8 * 1048576 },
    }));
    expect(await vacuumCollected(deps({ folderPath: "/vac-low" }), low)).toBe(false);
    // regression: one byte format everywhere (2026-12-16)
    expect(log).toHaveBeenCalledWith("extract cache vacuum skipped", expect.stringContaining("low disk: 1.0 MB free, 8.0 MB needed (2x the 4.0 MB file)"));
    expect(await vacuumCollected(deps({ folderPath: "/vac-low" }), ran)).toBe(true); // still owed
  });

  it("logs a failed vacuum and keeps it owed", async () => {
    sweepExtracted.mockResolvedValueOnce(1);
    await collectExtracted(deps({ folderPath: "/vac-e" }));
    const failed: VacuumRunner = vi.fn(async () => ({ ran: false as const, reason: "failed" as const, error: "disk full" }));
    expect(await vacuumCollected(deps({ folderPath: "/vac-e" }), failed)).toBe(false);
    expect(log).toHaveBeenCalledWith("extract cache vacuum skipped", "disk full");
    expect(await vacuumCollected(deps({ folderPath: "/vac-e" }), ran)).toBe(true);
  });
});
