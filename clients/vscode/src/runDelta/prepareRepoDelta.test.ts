import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_REGISTRIES, DELTA_CONFIG_PATH } from "@builderforce/agent-tools/run-delta";
import { fingerprintFile } from "../run/runChangeBaseline";
import { beforeOverrides, prepareRepoDelta, registriesOf } from "./prepareRepoDelta";
import type { RepoHostSources } from "./deltaHostSources";
import type { RepoGit } from "./gitSide";

vi.mock("vscode", () => ({ workspace: { workspaceFolders: [] }, l10n: { t: (m: string) => m } }));
vi.mock("../git/gitChanges", () => ({ refreshPendingChanges: () => undefined, detectPendingChanges: async () => ({ total: 0, repos: [] }) }));

const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await fs.rm(d, { recursive: true, force: true }); });

const HASH = "a".repeat(64);
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const gitWith = (blobs: Map<string, Uint8Array | null> | undefined): RepoGit => ({
  blobs: async () => blobs, head: async () => ({}), isAncestor: async () => true,
});

describe("beforeOverrides", () => {
  it("reads delta.json from the pre-image when it was dirty at baseline", async () => {
    const sources: RepoHostSources = { preimages: { read: async () => new Map([[HASH, bytes('{"a":1}')]]) } };
    expect(await beforeOverrides({ files: { [DELTA_CONFIG_PATH]: `sha256:${HASH}` } }, sources)).toEqual({ a: 1 });
  });

  it("is undefined when it did not exist at baseline", async () => {
    expect(await beforeOverrides({ files: { [DELTA_CONFIG_PATH]: undefined } }, {})).toBeUndefined();
  });

  it("reads it from the base commit when it was clean at baseline", async () => {
    const git = gitWith(new Map([[DELTA_CONFIG_PATH, bytes('{"b":2}')]]));
    expect(await beforeOverrides({ files: {}, baseCommit: "c".repeat(40) }, { git })).toEqual({ b: 2 });
  });

  it("throws unreadable when git cannot answer", async () => {
    await expect(beforeOverrides({ files: {}, baseCommit: "c".repeat(40) }, { git: gitWith(undefined) })).rejects.toThrow("unreadable:git-unavailable");
  });
});

describe("registriesOf", () => {
  it("regression: an unreadable baseline config falls back to the built-in registry and reports why", async () => {
    const out = await registriesOf({ files: { [DELTA_CONFIG_PATH]: `sha256:${HASH}` } }, {});
    expect(out.registries).toBe(DEFAULT_REGISTRIES);
    expect(out.dropped).toEqual(["unreadable:preimage-missing"]);
  });

  it("regression: invalid JSON is dropped as invalid:json", async () => {
    const sources: RepoHostSources = { preimages: { read: async () => new Map([[HASH, bytes("{nope")]]) } };
    const out = await registriesOf({ files: { [DELTA_CONFIG_PATH]: `sha256:${HASH}` } }, sources);
    expect(out.dropped).toEqual(["invalid:json"]);
  });

  it("keeps the raw config for the dynamic tier's policy", async () => {
    const git = gitWith(new Map([[DELTA_CONFIG_PATH, bytes('{"dynamic":{}}')]]));
    expect((await registriesOf({ files: {}, baseCommit: "c".repeat(40) }, { git })).raw).toEqual({ dynamic: {} });
  });
});

describe("prepareRepoDelta", () => {
  const COMMIT = "c".repeat(40);

  /** A root holding a.ts (after: "new"), whose base blob is "old". */
  async function setup() {
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "bf-prepare-")));
    dirs.push(root);
    await fs.writeFile(path.join(root, "a.ts"), "export const a = 'new';\n");
    const git: RepoGit = {
      blobs: async () => new Map([["a.ts", bytes("export const a = 'old';\n")]]),
      head: async () => ({ commit: COMMIT }), isAncestor: async () => true,
    };
    const afterHash = await fingerprintFile(path.join(root, "a.ts"));
    const files = [{ path: "a.ts", status: "modified", attribution: "run-modified-existing" as const, afterHash }];
    return { root, git, files, base: { root, baseCommit: COMMIT, files: {} } };
  }

  it("gathers both sides' texts and the engine input from the attributed files, the base and the mode", async () => {
    const { root, git, files, base } = await setup();
    const onError = vi.fn();
    const out = await prepareRepoDelta({ root, base, sources: { git }, files, runId: "run-1", mode: "autonomous", pastScores: async () => [7], onError });
    expect(out.prepared.input).toMatchObject({ runId: "run-1", mode: "autonomous", baseCommit: COMMIT });
    expect(out.prepared.input.files).toEqual([expect.objectContaining({ path: "a.ts", attribution: "run-modified-existing", beforeHash: expect.any(String), afterHash: expect.any(String) })]);
    expect(out.prepared.input.headSwitched).toBeUndefined();
    expect(Object.fromEntries(out.prepared.texts.before)["a.ts"]).toMatchObject({ text: "export const a = 'old';\n" });
    expect(Object.fromEntries(out.prepared.texts.after)["a.ts"]).toMatchObject({ text: "export const a = 'new';\n" });
    expect(out.prepared.pastScores).toEqual([7]);
    expect(out.dropped).toEqual([]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("marks a HEAD that moved to unrelated history as head-switched", async () => {
    const { root, git, files, base } = await setup();
    const switched: RepoGit = { ...git, head: async () => ({ commit: "d".repeat(40) }), isAncestor: async () => false };
    const out = await prepareRepoDelta({ root, base, sources: { git: switched }, files, runId: "r", mode: "interactive", pastScores: async () => [], onError: vi.fn() });
    expect(out.prepared.input.headSwitched).toBe(true);
  });

  it("regression: an aborted measurement stops the preparation", async () => {
    const { root, git, files, base } = await setup();
    const abort = new AbortController();
    abort.abort(new Error("stopped"));
    await expect(prepareRepoDelta({
      root, base, sources: { git }, files, runId: "r", mode: "interactive", pastScores: async () => [], onError: vi.fn(), signal: abort.signal,
    })).rejects.toThrow("stopped");
  });
});
