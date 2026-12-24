import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ log: vi.fn() }));

vi.mock("vscode", () => ({
  EventEmitter: class {
    event = () => ({ dispose() {} });
    fire() {}
  },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
}));
vi.mock("../host/hostLog", () => ({ hostLog: mocks.log }));

const dir = mkdtempSync(join(tmpdir(), "bfi-announcement-"));
let readBfiAnnouncement: typeof import("./gateway").readBfiAnnouncement;

describe("readBfiAnnouncement", () => {
  beforeAll(async () => {
    ({ readBfiAnnouncement } = await import("./gateway"));
  }, 120_000);
  afterEach(() => {
    vi.unstubAllEnvs();
    mocks.log.mockClear();
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("reads the port and pid `bfi serve` announced", () => {
    const file = join(dir, "bfi.json");
    writeFileSync(file, JSON.stringify({ port: 11434, pid: 321, token: "t" }));
    vi.stubEnv("BFI_DISCOVERY", file);
    expect(readBfiAnnouncement()).toEqual({ endpoint: { baseUrl: "http://127.0.0.1:11434", token: "t" }, port: 11434, pid: 321 });
    expect(mocks.log).not.toHaveBeenCalled();
  });

  it("treats a missing file as no server, silently", () => {
    vi.stubEnv("BFI_DISCOVERY", join(dir, "absent.json"));
    expect(readBfiAnnouncement()).toBeNull();
    expect(mocks.log).not.toHaveBeenCalled();
  });

  it("regression: logs a read failure that is not a missing file (never swallows it)", () => {
    vi.stubEnv("BFI_DISCOVERY", dir); // a directory: EISDIR, not ENOENT
    expect(readBfiAnnouncement()).toBeNull();
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("[bfi] could not read"));
  });

  it("regression: logs an announcement that is not JSON", () => {
    const file = join(dir, "broken.json");
    writeFileSync(file, "{not json");
    vi.stubEnv("BFI_DISCOVERY", file);
    expect(readBfiAnnouncement()).toBeNull();
    expect(mocks.log).toHaveBeenCalledTimes(1);
  });
});
