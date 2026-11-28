import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { planKnowledgeReviewDetail, type KnowledgeFs } from "@builderforce/agent-tools/knowledge";
import { InMemoryIngestManifest } from "@seanhogg/builderforce-memory/ingest";
import { memoryHashCache } from "@seanhogg/builderforce-memory/knowledge";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDirectorySource } from "../knowledge/vscodeDirectorySource";
import type { ScanKnowledge } from "./codebaseScanKnowledge";
import { scanCodebase } from "./codebaseScan";

const loadKnowledge = vi.hoisted(() => vi.fn<() => Promise<ScanKnowledge>>());
const complete = vi.hoisted(() => vi.fn<() => Promise<string>>());
vi.mock("./codebaseScanKnowledge", () => ({ loadScanKnowledge: loadKnowledge }));
vi.mock("../models/modelRouting", () => ({ routeComplete: complete }));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

const nodeFs: KnowledgeFs = {
  async readDirectory(dir) {
    return (await fs.readdir(dir, { withFileTypes: true }))
      .filter((entry) => !entry.isSymbolicLink())
      .map((entry) => [entry.name, entry.isDirectory() ? "dir" : "file"]);
  },
  async stat(file) {
    const stat = await fs.stat(file);
    return { mtime: stat.mtimeMs, size: stat.size };
  },
  readFile: fs.readFile,
};

let root: string;
let cache: Map<string, string>;
const SECRET = {} as never;
const ROUTE = { model: "test" };

async function put(file: string, body = "x"): Promise<void> {
  const target = path.join(root, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, body);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(tmpdir(), "bf-scan-"));
  cache = new Map();
  const hashCache = memoryHashCache();
  const manifest = new InMemoryIngestManifest();
  complete.mockReset().mockResolvedValue("Remembered overview");
  loadKnowledge.mockImplementation(async () => ({
    plan: await planKnowledgeReviewDetail({
      source: createDirectorySource({ fs: nodeFs, rootPath: root, rootId: "test-root", title: "test", yieldEvery: 0, hashCache }),
      store: {} as never,
      manifest,
    }, { compare: false }),
    facts: { indexedFiles: 2, findings: 1 },
    overview: { read: (digest) => cache.get(digest), write: (digest, text) => { cache.clear(); cache.set(digest, text); } },
  }));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("codebase scan projection", () => {
  it("renders existing grounding and on-disk artifacts from the local plan while signed out", async () => {
    await put(".gitignore", "secret.txt\nbuild-out/\n");
    await put("package.json", "{}");
    await put("README.md", "# Project");
    await put("secret.txt");
    await put("docs/guide.md");
    await put("docs/notes.txt");
    await put("src/a.ts");
    await put("node_modules/dep/index.js");
    await put("build-out/x.js");
    await put("a/b/c/d/e/f/seven.ts");
    await put("a/b/c/d/e/f/g/eight.ts");
    await put("bf-verify-fdc/package.json");
    await put("_cubecl_src/cubecl/Cargo.toml");
    await put(".builderforce/scan.json", "{}");

    const result = await scanCodebase(SECRET, root, null);
    const resultAgain = await scanCodebase(SECRET, root, null);
    expect(resultAgain).toEqual(result);
    expect(complete).not.toHaveBeenCalled();
    expect(result.overviewStatus).toEqual({ status: "skipped", reason: "no-model-route" });
    expect(result.manifests).toEqual(["package.json"]);
    expect(result.grounding).toContain("docs/guide.md");
    expect(result.grounding).not.toMatch(/secret\.txt|docs\/notes\.txt|node_modules|build-out|bf-verify-fdc|_cubecl_src/);
    expect(await fs.readFile(path.join(root, ".builderforce", "context.yaml"), "utf8")).toContain(".ts:2");
    expect(await fs.readFile(path.join(root, ".builderforce", "architecture.md"), "utf8")).toContain("Indexed files: 2\nRule findings: 1");
    expect(await fs.readFile(path.join(root, ".builderforce", "README.md"), "utf8")).not.toContain("scan.json");
    await expect(fs.stat(path.join(root, ".builderforce", "scan.json"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("reuses a successful overview offline and refreshes it after source facts change", async () => {
    await put("src/a.ts", "hello");
    await scanCodebase(SECRET, root, ROUTE);
    expect(complete).toHaveBeenCalledTimes(1);
    expect((await scanCodebase(SECRET, root, null)).overview).toBe("Remembered overview");
    expect((await scanCodebase(SECRET, root, ROUTE)).overview).toBe("Remembered overview");
    expect(complete).toHaveBeenCalledTimes(1);

    const file = path.join(root, "src", "a.ts");
    const { atime, mtime } = await fs.stat(file);
    await fs.writeFile(file, "world");
    await fs.utimes(file, atime, mtime);
    expect((await scanCodebase(SECRET, root, null)).overview).toBe("");
    await scanCodebase(SECRET, root, ROUTE);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("leaves model failures out of the cache and honors a forced refresh", async () => {
    await put("src/a.ts");
    complete.mockRejectedValueOnce(new Error("unreachable"));
    expect((await scanCodebase(SECRET, root, ROUTE)).overviewStatus).toEqual({ status: "skipped", reason: "call-failed" });
    expect(cache.size).toBe(0);
    await scanCodebase(SECRET, root, ROUTE);
    await scanCodebase(SECRET, root, ROUTE, true);
    expect(complete).toHaveBeenCalledTimes(3);
  });

  it("keeps the overview and local projection when its metadata store is read-only", async () => {
    await put("src/a.ts");
    const knowledge = await loadKnowledge();
    knowledge.overview.write = () => { throw new Error("knowledge_index_format_newer"); };
    loadKnowledge.mockResolvedValueOnce(knowledge);

    const scan = await scanCodebase(SECRET, root, ROUTE);
    expect(scan.overview).toBe("Remembered overview");
    expect(await fs.readFile(path.join(root, ".builderforce", "architecture.md"), "utf8")).toContain(scan.overview);
    expect(cache.size).toBe(0);
  });
});
