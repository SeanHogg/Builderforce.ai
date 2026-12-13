/**
 * The background plan is single-flight per root (`sharedPlan.ts`): a second `reviewRoot` of the same root, with its OWN `open`,
 * joins the walk in flight, and still records the plan in its own ports (`adopt`) so its tree digest and run path match the walker's.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ ports: [] as Array<{ plan: ReturnType<typeof vi.fn>; adopt: ReturnType<typeof vi.fn> }>, release: undefined as undefined | (() => void) }));

vi.mock("vscode", () => ({ workspace: { workspaceFolders: [] }, window: {}, l10n: { t: (m: string) => m } }));
vi.mock("../bfApi", () => ({ fetchAuthed: async () => new Response("{}", { status: 429 }) }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined }));
vi.mock("../tools/capabilityContext", () => ({ currentCapabilityInputs: () => ({ signedIn: false, synchronize: false, gatewayInference: false, connectedFeatures: false }) }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn(), reportExtensionError: vi.fn() }));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("./index/hostKnowledgeIndex", () => ({ getHostKnowledgeIndex: async () => undefined }));
vi.mock("./knowledgeFs", () => ({ vscodeKnowledgeFs: () => ({}), workspaceKnowledgeFiles: () => ({}) }));
vi.mock("./vscodeDirectorySource", () => ({ createDirectorySource: () => ({ skippedFolders: () => [] }) }));
vi.mock("./knowledgeJudgement", () => ({ editorJudgement: async () => undefined, judgeConfigured: async () => false }));
vi.mock("@builderforce/agent-tools/prefetch", () => ({ readPartitions: async () => undefined }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ NOT_SIGNED_IN: "not-signed-in" }));
vi.mock("./planSentinel", () => ({ planSentinelOf: () => ({ get: () => undefined, set: () => undefined }) }));
vi.mock("./hostMemoryLow", () => ({ assertHostMemoryResampled: async () => undefined }));
vi.mock("./reviewPortsFor", () => ({
  reviewPortsFor: () => {
    const detail = { plan: { merkleRoot: "m" } };
    const made = {
      plan: vi.fn(async () => { await new Promise<void>((resolve) => { mocks.release = resolve; }); return detail; }),
      adopt: vi.fn(),
    };
    mocks.ports.push(made);
    return made;
  },
}));

import { reviewRoot } from "./knowledgeService";
import { walkSkippedFolders } from "./sharedPlan";

const root = { rootId: "r", title: "r", rootPath: "/w", folderPath: "/w", rel: "" };
const open = () => ({ root, migrated: Promise.resolve(), source: { skippedFolders: () => [] } }) as never;
const recorder = { planned: vi.fn() } as never;

afterEach(() => { mocks.ports.length = 0; mocks.release = undefined; });

describe("reviewRoot().backgroundPlan single-flight", () => {
  it("regression: a joiner walks nothing, gets the walker's detail, and BOTH ports adopt it", async () => {
    const walker = reviewRoot({} as never, root, { open: open(), recorder });
    const joiner = reviewRoot({} as never, root, { open: open(), recorder });
    const a = walker.backgroundPlan();
    await vi.waitFor(() => expect(mocks.release).toBeDefined());
    const b = joiner.backgroundPlan();
    mocks.release!();
    const [da, db] = await Promise.all([a, b]);
    expect(db).toBe(da);
    const [walkerPorts, joinerPorts] = mocks.ports;
    expect(walkerPorts!.plan).toHaveBeenCalledTimes(1);
    expect(joinerPorts!.plan).not.toHaveBeenCalled();
    expect(walkerPorts!.adopt).toHaveBeenCalledWith(da);
    expect(joinerPorts!.adopt).toHaveBeenCalledWith(da);
  });

  it("regression: a joiner reads the skipped folders the walker's walk recorded (its own source never walked)", async () => {
    const skipped = [{ path: "pkg", reason: "nested-checkout" as const }];
    const openWith = (folders: typeof skipped) => ({ root, migrated: Promise.resolve(), source: { skippedFolders: () => folders } }) as never;
    const walker = reviewRoot({} as never, root, { open: openWith(skipped), recorder });
    const joiner = reviewRoot({} as never, root, { open: openWith([]), recorder });
    const a = walker.backgroundPlan();
    await vi.waitFor(() => expect(mocks.release).toBeDefined());
    const b = joiner.backgroundPlan();
    mocks.release!();
    await Promise.all([a, b]);
    expect(walkSkippedFolders(root.rootId, () => [])).toEqual(skipped);
  });
});
