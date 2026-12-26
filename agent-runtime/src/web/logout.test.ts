import fs from "node:fs";
import fsPromises from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const runtime = {
  log: vi.fn(),
  error: vi.fn(),
  exit: vi.fn(),
};

describe("web logout", () => {
  let fixtureRoot = "";
  let caseId = 0;
  let logoutWeb: typeof import("./auth-store.js").logoutWeb;
  let webAuthExists: typeof import("./auth-store.js").webAuthExists;

  beforeAll(async () => {
    fixtureRoot = await fsPromises.mkdtemp(path.join(os.tmpdir(), "builderforce-test-web-logout-"));
    ({ logoutWeb, webAuthExists } = await import("./auth-store.js"));
  });

  afterAll(async () => {
    await fsPromises.rm(fixtureRoot, { recursive: true, force: true });
  });

  const makeCaseDir = async () => {
    const dir = path.join(fixtureRoot, `case-${caseId++}`);
    await fsPromises.mkdir(dir, { recursive: true });
    return dir;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deletes cached credentials when present", { timeout: 60_000 }, async () => {
    const authDir = await makeCaseDir();
    fs.writeFileSync(path.join(authDir, "creds.json"), "{}");
    const result = await logoutWeb({ authDir, runtime: runtime as never });
    expect(result).toBe(true);
    expect(fs.existsSync(authDir)).toBe(false);
  });

  it("no-ops when nothing to delete", { timeout: 60_000 }, async () => {
    const authDir = await makeCaseDir();
    const result = await logoutWeb({ authDir, runtime: runtime as never });
    expect(result).toBe(false);
    expect(runtime.log).toHaveBeenCalled();
  });

  it("keeps shared oauth.json when using legacy auth dir", async () => {
    const credsDir = await makeCaseDir();
    fs.writeFileSync(path.join(credsDir, "creds.json"), "{}");
    fs.writeFileSync(path.join(credsDir, "oauth.json"), '{"token":true}');
    fs.writeFileSync(path.join(credsDir, "session-abc.json"), "{}");

    const result = await logoutWeb({
      authDir: credsDir,
      isLegacyAuthDir: true,
      runtime: runtime as never,
    });
    expect(result).toBe(true);
    expect(fs.existsSync(path.join(credsDir, "oauth.json"))).toBe(true);
    expect(fs.existsSync(path.join(credsDir, "creds.json"))).toBe(false);
    expect(fs.existsSync(path.join(credsDir, "session-abc.json"))).toBe(false);
  });

  it("regression: a legacy logout leaves no .bak or newer key file that a relink would read back", async () => {
    // Baileys 7.1+ keeps the previous content of every key file as .bak and reads it when the file itself is gone.
    const credsDir = await makeCaseDir();
    const keep = ["oauth.json", "telegram-allowFrom.json", "lid-mapping-123_reverse.json"];
    const login = [
      "creds.json",
      "creds.json.bak",
      "creds.json.tmp",
      "session-123.0.json.bak",
      "pre-key-1.json.tmp",
      "identity-key-123.0.json",
      "message-secret-abc.json",
    ];
    for (const name of [...keep, ...login]) {
      fs.writeFileSync(path.join(credsDir, name), "{}");
    }

    await logoutWeb({ authDir: credsDir, isLegacyAuthDir: true, runtime: runtime as never });

    expect(fs.readdirSync(credsDir).toSorted()).toEqual(keep.toSorted());
  });

  // Baileys reads creds.json.bak when creds.json is damaged, and refuses to start when both are.
  for (const [name, backup] of [
    ["with a good backup", '{"me":{"id":"1@s.whatsapp.net"}}'],
    ["with a damaged backup", '{"me":'],
  ] as const) {
    const writeDamagedLogin = async () => {
      const dir = await makeCaseDir();
      fs.writeFileSync(path.join(dir, "creds.json"), '{"me":');
      fs.writeFileSync(path.join(dir, "creds.json.bak"), backup);
      fs.writeFileSync(path.join(dir, "session-123.0.json"), "{}");
      return dir;
    };

    it(`regression: a damaged creds.json ${name} is removed from an account folder`, async () => {
      const authDir = await writeDamagedLogin();
      expect(await logoutWeb({ authDir, runtime: runtime as never })).toBe(true);
      expect(fs.existsSync(authDir)).toBe(false);
    });

    it(`regression: a damaged creds.json ${name} is removed from the shared folder, which keeps the rest`, async () => {
      const authDir = await writeDamagedLogin();
      fs.writeFileSync(path.join(authDir, "oauth.json"), "{}");
      expect(await logoutWeb({ authDir, isLegacyAuthDir: true, runtime: runtime as never })).toBe(true);
      expect(fs.readdirSync(authDir)).toEqual(["oauth.json"]);
    });
  }

  it("regression: a creds.json that does not parse is restored from a good backup, like a missing one", async () => {
    const authDir = await makeCaseDir();
    const credsPath = path.join(authDir, "creds.json");
    fs.writeFileSync(credsPath, '{"me":');
    expect(await webAuthExists(authDir)).toBe(false);

    fs.writeFileSync(`${credsPath}.bak`, '{"me":{}}');
    expect(await webAuthExists(authDir)).toBe(true);
    expect(fs.readFileSync(credsPath, "utf-8")).toBe('{"me":{}}');
  });
});
