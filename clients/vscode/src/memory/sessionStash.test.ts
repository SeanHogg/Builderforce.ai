import { describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { areaOfMapKey, dropStashed, readStash, stashLines, stashPath, stashRunKnowledge, STASH_FACTS_FILE, STASH_MAPS_FILE } from "./sessionStash";

const at = "2026-12-04T09:00:00.000Z";

describe("stashLines", () => {
  it("writes one map line and one fact line per fact, facts carrying the map's area", () => {
    const { maps, facts } = stashLines({ key: "codemap:web/src", content: "# web/src", facts: [{ content: "A fact." }, { content: "  " }], at });
    expect(JSON.parse(maps)).toEqual({ key: "codemap:web/src", content: "# web/src", at });
    expect(facts.trim().split("\n").map((l) => JSON.parse(l))).toEqual([{ area: "web/src", text: "A fact.", at }]);
  });
  it("omits the area when the run left no map, and writes nothing for nothing", () => {
    expect(JSON.parse(stashLines({ facts: [{ content: "A fact." }], at }).facts)).toEqual({ text: "A fact.", at });
    expect(stashLines({ facts: [], at })).toEqual({ maps: "", facts: "" });
  });
  it("areaOfMapKey names the area of a codemap key only", () => {
    expect(areaOfMapKey("codemap:a/b")).toBe("a/b");
    expect(areaOfMapKey("learned:x")).toBeUndefined();
  });
});

describe("stash on disk", () => {
  it("regression: appends JSON lines under memory/session, reads them back, drops only what was consumed", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-stash-"));
    await stashRunKnowledge(root, { key: "codemap:a", content: "# a", facts: [{ content: "one" }], at });
    const first = await readStash(root, () => undefined);
    await stashRunKnowledge(root, { key: "codemap:b", content: "# b", facts: [{ content: "two" }], at });
    await dropStashed(root, first);
    const rest = await readStash(root, () => undefined);
    expect(rest.maps.map((m) => m.key)).toEqual(["codemap:b"]);
    expect(rest.facts.map((f) => f.text)).toEqual(["two"]);
    expect(stashPath(root, STASH_MAPS_FILE)).toContain(path.join(".builderforce", "memory", "session"));
  });
  it("reports an unreadable line and keeps the rest", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-stash-"));
    await fs.mkdir(path.dirname(stashPath(root, STASH_FACTS_FILE)), { recursive: true });
    await fs.writeFile(stashPath(root, STASH_FACTS_FILE), `not json\n${JSON.stringify({ text: "ok", at })}\n`);
    const logs: string[] = [];
    const stash = await readStash(root, (l) => logs.push(l));
    expect(stash.facts).toHaveLength(1);
    expect(stash.factLines).toBe(2);
    expect(logs).toHaveLength(1);
  });
  it("reports a failed write instead of rejecting", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-stash-"));
    await fs.mkdir(path.join(root, ".builderforce"), { recursive: true });
    await fs.writeFile(path.join(root, ".builderforce", "memory"), "a file, not a directory");
    const logs: string[] = [];
    await expect(stashRunKnowledge(root, { key: "codemap:a", content: "# a", facts: [], at }, (l) => logs.push(l))).resolves.toBeUndefined();
    expect(logs).toHaveLength(1);
  });
});
