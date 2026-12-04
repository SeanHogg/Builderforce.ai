/**
 * regression: the editor's run end stashes the run's code map (and learned facts) in short-term memory
 * (`.builderforce/memory/session/`) for the next consolidation to promote to long-term.
 */

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { RunKnowledgeRecorder } from "@builderforce/agent-tools";

vi.mock("../bfApi", () => ({ rememberProjectFact }));
vi.mock("../gateway/gateway", () => ({ getApiKey: vi.fn(async () => "k") }));
const stream = vi.hoisted(() => vi.fn(async () => ({ text: JSON.stringify([{ key: "specs-live-in", kind: "root_cause", content: "The specs live in docs/specs and a.md owns the PRD index." }]) })));
vi.mock("../models/modelRouting", () => ({ resolveModelRoute: vi.fn(async () => ({})), routeStream: () => stream }));
const rememberProjectFact = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("../memory/sessionNotes", () => ({ appendSessionNote: vi.fn(async () => undefined) }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ noteRunStep: vi.fn(), withRunUsage: (s: unknown) => s }));

import { recordEditorRunEnd } from "./editorRunEnd";
import { readStash } from "../memory/sessionStash";
import { finishedRun } from "@builderforce/agent-run/memory";

describe("recordEditorRunEnd stash", () => {
  it("regression: a run's code map lands in memory/session/maps.jsonl of the open folder", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-runend-"));
    const run = new RunKnowledgeRecorder();
    for (const p of ["docs/specs/a.md", "docs/specs/b.md", "docs/specs/c.md"]) run.record("read_file", { path: p });
    await recordEditorRunEnd(
      {} as never,
      root,
      "s",
      run,
      { memory: true, projectId: 12, learn: false },
      { ledger: {} as never, chatId: 7, runKey: 70, identity: { serverIdFor: vi.fn(async () => 1) } },
    );
    await vi.waitFor(async () => expect((await readStash(root, () => undefined)).maps.map((m) => m.key)).toEqual(["codemap:docs/specs"]));
  });

  it("regression: a run with NO project still stashes its map and learned facts, and writes no project fact", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-runend-"));
    const run = new RunKnowledgeRecorder();
    for (const p of ["docs/specs/a.md", "docs/specs/b.md", "docs/specs/c.md"]) run.record("read_file", { path: p });
    rememberProjectFact.mockClear();
    await recordEditorRunEnd(
      {} as never,
      root,
      "s",
      finishedRun(run, "The PRD index is owned by docs/specs/a.md."),
      { memory: true, projectId: null as never },
      { ledger: {} as never, chatId: 7, runKey: 70, identity: { serverIdFor: vi.fn(async () => 1) } },
    );
    await vi.waitFor(async () => {
      const stash = await readStash(root, () => undefined);
      expect(stash.maps.map((m) => m.key)).toEqual(["codemap:docs/specs"]);
      expect(stash.facts.map((f) => f.text)).toEqual(["The specs live in docs/specs and a.md owns the PRD index."]);
    });
    expect(rememberProjectFact).not.toHaveBeenCalled();
  });
});
