import { beforeEach, describe, expect, it, vi } from "vitest";
import { bindWorkForSync, createMemoryLocalFirstStore, UNBOUND_DESTINATION } from "@builderforce/local-first";

const showInputBox = vi.fn();
const showWarningMessage = vi.fn();
const workspaceTenantId = vi.fn();
const showInformationMessage = vi.fn();
const showErrorMessage = vi.fn();
const executeCommand = vi.fn();
const createProject = vi.fn();
const handlePlanLimit = vi.fn(async (_message: string) => undefined);
const setSelectedProject = vi.fn();
const localBrainApplication = vi.fn();

vi.mock("vscode", () => ({
  window: {
    showWarningMessage: (...a: unknown[]) => showWarningMessage(...a),
    showInputBox: (...a: unknown[]) => showInputBox(...a),
    showInformationMessage: (...a: unknown[]) => showInformationMessage(...a),
    showErrorMessage: (...a: unknown[]) => showErrorMessage(...a),
  },
  commands: { executeCommand: (...a: unknown[]) => executeCommand(...a) },
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)])) },
}));
vi.mock("../bfApi", () => ({
  workspaceTenantId: () => workspaceTenantId(),
  getTenantJwt: vi.fn(),
  createProject: (...a: unknown[]) => createProject(...a),
  invalidateTasks: vi.fn(),
}));
vi.mock("../project/projectNames", () => ({ invalidateProjectNames: vi.fn() }));
vi.mock("../project/projectState", () => ({ setSelectedProject: (...a: unknown[]) => setSelectedProject(...a) }));
vi.mock("./planLimit", () => ({ handlePlanLimit: (message: string) => handlePlanLimit(message) }));
vi.mock("../localFirst/localFirstStore", () => ({ localBrainApplication: () => localBrainApplication() }));

import { createLocalProjectInteractive, createProjectInteractive } from "./createProjectInteractive";

const secrets = {};
const context = { secrets } as never;

beforeEach(() => {
  vi.clearAllMocks();
  workspaceTenantId.mockReset().mockReturnValue(1);
});

describe("createProjectInteractive", () => {
  it("files a signed-out project locally and later binds its original client id", async () => {
    const store = createMemoryLocalFirstStore();
    const deviceId = "test-device";
    localBrainApplication.mockReturnValue({ store, deviceId });
    showInputBox.mockResolvedValue("  Offline project ");
    await createLocalProjectInteractive(context);

    const saved = (await store.export()).records[0]!;
    expect(saved).toMatchObject({ entityType: "project", destination: UNBOUND_DESTINATION, payload: { name: "Offline project" } });
    expect(createProject).not.toHaveBeenCalled();

    const afterRestart = createMemoryLocalFirstStore(await store.export());
    const destination = { kind: "bound", accountId: "account-1", tenantId: "1" } as const;
    expect(await bindWorkForSync(afterRestart, deviceId, destination)).toBe(1);
    await expect(afterRestart.read((tx) => tx.get("project", saved.id))).resolves.toMatchObject({ id: saved.id, destination });
    await expect(afterRestart.read(async (tx) => (await tx.pending(destination)).filter((event) => event.entityType === "project"))).resolves.toEqual([
      expect.objectContaining({ entityType: "project", clientEntityId: saved.id, operation: "import" }),
    ]);
  });

  it("creates with the modality, selects the project and says so", async () => {
    showInputBox.mockResolvedValue("  Demo ");
    createProject.mockResolvedValue({ id: 9, name: "Demo" });
    const project = await createProjectInteractive(context, { modality: "evermind" });
    expect(createProject).toHaveBeenCalledWith(secrets, "Demo", "evermind");
    expect(setSelectedProject).toHaveBeenCalledWith({ id: 9, name: "Demo" });
    expect(showInformationMessage).toHaveBeenCalled();
    expect(project).toEqual({ id: 9, name: "Demo" });
  });

  it("does nothing when the name prompt is dismissed", async () => {
    showInputBox.mockResolvedValue(undefined);
    expect(await createProjectInteractive(context)).toBeUndefined();
    expect(createProject).not.toHaveBeenCalled();
  });

  it("routes a 402 to the plan-limit upgrade prompt, not a plain error", async () => {
    showInputBox.mockResolvedValue("Demo");
    createProject.mockRejectedValue(new Error("HTTP 402: limit"));
    expect(await createProjectInteractive(context)).toBeUndefined();
    expect(handlePlanLimit).toHaveBeenCalledTimes(1);
    expect(showErrorMessage).not.toHaveBeenCalled();
    expect(setSelectedProject).not.toHaveBeenCalled();
  });

  describe("project permission recovery", () => {
    const denial = Object.assign(new Error(`/api/projects → HTTP 403 {"error":"Requires the 'project:write' permission"}`), { status: 403 });

    beforeEach(() => {
      showInputBox.mockResolvedValue("Demo");
      showWarningMessage.mockResolvedValue("Switch or create a workspace");
      workspaceTenantId.mockReset().mockReturnValueOnce(1).mockReturnValue(2);
      executeCommand.mockResolvedValue(2);
      createProject.mockRejectedValue(denial);
    });

    it("keeps the name and starter and creates in the chosen workspace", async () => {
      createProject.mockRejectedValueOnce(denial).mockResolvedValueOnce({ id: 9, name: "Demo" });
      await expect(createProjectInteractive(context, { modality: "finetune" })).resolves.toMatchObject({ id: 9 });
      expect(executeCommand).toHaveBeenCalledWith("builderforce.createWorkspace");
      expect(showInputBox).toHaveBeenCalledTimes(1);
      expect(createProject).toHaveBeenNthCalledWith(2, secrets, "Demo", "finetune", 2);
      expect(setSelectedProject).toHaveBeenCalledTimes(1);
    });

    it.each([undefined, 1, 3])("stops on a cancelled, unchanged or stale workspace choice (%s)", async (id) => {
      executeCommand.mockResolvedValue(id);
      expect(await createProjectInteractive(context)).toBeUndefined();
      expect(createProject).toHaveBeenCalledTimes(1);
      expect(setSelectedProject).not.toHaveBeenCalled();
    });

    it("stops after a second refusal", async () => {
      await createProjectInteractive(context);
      expect(createProject).toHaveBeenCalledTimes(2);
      expect(showWarningMessage).toHaveBeenCalledTimes(1);
      expect(showErrorMessage).toHaveBeenCalledWith(expect.stringContaining("project:write"));
    });

    it("leaves unrelated 403s alone", async () => {
      createProject.mockRejectedValueOnce(Object.assign(new Error("HTTP 403 forbidden"), { status: 403 }));
      await createProjectInteractive(context);
      expect(showWarningMessage).not.toHaveBeenCalled();
      expect(createProject).toHaveBeenCalledTimes(1);
    });
  });

  it("regression: an unresolved workspace cannot submit a project", async () => {
    showInputBox.mockResolvedValue("Demo");
    workspaceTenantId.mockReturnValue(undefined);
    expect(await createProjectInteractive(context)).toBeUndefined();
    expect(createProject).not.toHaveBeenCalled();
  });

  it("regression: a cold start resolves the workspace before creating and discards a late result", async () => {
    showInputBox.mockResolvedValue("Demo");
    workspaceTenantId.mockReset().mockReturnValueOnce(undefined).mockReturnValueOnce(7).mockReturnValue(8);
    createProject.mockResolvedValueOnce({ id: 9, name: "Demo" });
    expect(await createProjectInteractive(context)).toBeUndefined();
    expect(createProject).toHaveBeenCalledOnce();
    expect(setSelectedProject).not.toHaveBeenCalled();
  });

  it("regression: a completed create cannot select a project in another workspace", async () => {
    showInputBox.mockResolvedValue("Demo");
    workspaceTenantId.mockReset().mockReturnValueOnce(7).mockReturnValue(8);
    createProject.mockResolvedValueOnce({ id: 9, name: "Demo" });
    expect(await createProjectInteractive(context)).toBeUndefined();
    expect(setSelectedProject).not.toHaveBeenCalled();
  });

  it("shows any other failure", async () => {
    showInputBox.mockResolvedValue("Demo");
    createProject.mockRejectedValue(new Error("HTTP 500"));
    await createProjectInteractive(context);
    expect(showErrorMessage).toHaveBeenCalledTimes(1);
    expect(handlePlanLimit).not.toHaveBeenCalled();
  });
});
