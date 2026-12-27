import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROJECT_TYPES, firstRunSteps, projectTypeById } from "@builderforce/ide-templates/project-types";

const executeCommand = vi.fn(async (..._args: unknown[]) => undefined as unknown);
const openExternal = vi.fn(async (_uri: unknown) => true);
const showQuickPick = vi.fn();
const showInformationMessage = vi.fn();
const showErrorMessage = vi.fn();
const prepare = vi.fn(async () => "downloaded");
/** The person's SAVED inference mode (user settings) and the settings write spy. */
let savedMode: string | undefined = "hybrid";
const updateSetting = vi.fn(async () => undefined);

vi.mock("vscode", () => ({
  workspace: {
    getConfiguration: () => ({ inspect: () => ({ globalValue: savedMode }), update: (...args: unknown[]) => updateSetting(...(args as [])) }),
  },
  ConfigurationTarget: { Global: 1 },
  commands: { executeCommand: (...args: unknown[]) => executeCommand(...args) },
  env: { openExternal: (uri: unknown) => openExternal(uri) },
  window: {
    showQuickPick: (...args: unknown[]) => showQuickPick(...args),
    showInformationMessage: (...args: unknown[]) => showInformationMessage(...args),
    showErrorMessage: (...args: unknown[]) => showErrorMessage(...args),
    withProgress: (_options: unknown, task: () => Promise<unknown>) => task(),
  },
  ProgressLocation: { Window: 10, Notification: 15 },
  Uri: { parse: (value: string) => ({ toString: () => value }) },
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)])) },
}));
vi.mock("../hostBfi/provision", () => ({ hostModelProvisioner: { prepare: () => prepare() } }));

import { OPEN_CHAT_COMMAND, prepareOutcomeMessage } from "./deviceSteps";
import { inferenceModeState, setSessionInferenceMode } from "../models/inferenceModeSetting";
import { runProjectTypeActions } from "./projectTypeActions";
import { PROJECT_TYPE_TEXT_KEYS } from "./projectTypeText";

const context = { projectId: 7, webBaseUrl: "https://app.example" };

beforeEach(() => {
  vi.clearAllMocks();
  prepare.mockResolvedValue("downloaded");
  savedMode = "hybrid";
  setSessionInferenceMode(undefined);
});

describe('"Get this machine ready"', () => {
  it("runs the shared provisioning step first for each local-model project type", async () => {
    for (const id of ["ai-existing", "ai-knowledge-pack"]) {
      prepare.mockClear();
      showQuickPick.mockResolvedValue(undefined);
      await runProjectTypeActions(firstRunSteps(projectTypeById(id)!), context);
      expect(prepare, id).toHaveBeenCalledTimes(1);
    }
  });

  it("does not run for the types without a local model", async () => {
    for (const id of ["roblox", "movie", "ai-scratch", "ai-optimization"]) {
      await runProjectTypeActions(firstRunSteps(projectTypeById(id)!), context);
    }
    expect(prepare).not.toHaveBeenCalled();
  });

  it("goes on with the first run whatever the outcome", async () => {
    for (const outcome of ["unavailable", "cached", "no-fit", "failed", "cancelled", "downloaded"]) {
      executeCommand.mockClear();
      prepare.mockResolvedValueOnce(outcome);
      await runProjectTypeActions([{ kind: "prepareDevice" }, { kind: "command", command: "builderforce.next" }], context);
      expect(executeCommand, outcome).toHaveBeenCalledWith("builderforce.next");
    }
  });

  it("tells the person only what the download notification does not", () => {
    expect(prepareOutcomeMessage("cached")).toMatch(/ready/);
    expect(prepareOutcomeMessage("no-fit")).toMatch(/cloud/);
    expect(prepareOutcomeMessage("unavailable")).toMatch(/cloud/);
    expect(prepareOutcomeMessage("downloaded")).toBeUndefined();
    expect(prepareOutcomeMessage("failed")).toBeUndefined();
  });
});

describe('"Try it on this machine"', () => {
  const existing = () => firstRunSteps(projectTypeById("ai-existing")!);

  it("offers it after the pick; trying runs the chat on this machine and skips the studio", async () => {
    executeCommand.mockResolvedValueOnce(true); // the model pick
    showQuickPick.mockImplementationOnce(async (items: { label: string }[]) => items[0]);
    await runProjectTypeActions(existing(), context);
    const labels = (showQuickPick.mock.calls[0]![0] as { label: string }[]).map((item) => item.label);
    expect(labels).toEqual(["Try it on this machine", "Fine-tune in the Model Studio"]);
    expect(inferenceModeState().mode).toBe("local-only");
    expect(executeCommand).toHaveBeenCalledWith(OPEN_CHAT_COMMAND);
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("regression: trying it never writes the saved inference mode, and Switch back restores it exactly", async () => {
    executeCommand.mockResolvedValueOnce(true);
    showQuickPick.mockImplementationOnce(async (items: { label: string }[]) => items[0]);
    let answer: (choice: string | undefined) => void = () => undefined;
    showInformationMessage.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await runProjectTypeActions(existing(), context);

    expect(updateSetting).not.toHaveBeenCalled();
    expect(executeCommand).not.toHaveBeenCalledWith("builderforce.setInferenceMode", expect.anything());
    expect(showInformationMessage).toHaveBeenCalledWith(expect.stringMatching(/^Switched to Local only for now/), "Switch back");
    expect(inferenceModeState()).toMatchObject({ mode: "local-only" });

    answer("Switch back");
    await vi.waitFor(() => expect(inferenceModeState().mode).toBe("hybrid"));
    expect(updateSetting).not.toHaveBeenCalled();
  });

  it("restores an unchosen mode as unchosen (nothing saved before, nothing saved after)", async () => {
    savedMode = undefined;
    executeCommand.mockResolvedValueOnce(true);
    showQuickPick.mockImplementationOnce(async (items: { label: string }[]) => items[0]);
    showInformationMessage.mockResolvedValueOnce("Switch back");
    const before = inferenceModeState();
    await runProjectTypeActions(existing(), context);
    await vi.waitFor(() => expect(inferenceModeState()).toEqual(before));
    expect(updateSetting).not.toHaveBeenCalled();
  });

  it("does not offer Switch back when the person already runs Local only", async () => {
    savedMode = "local-only";
    executeCommand.mockResolvedValueOnce(true);
    showQuickPick.mockImplementationOnce(async (items: { label: string }[]) => items[0]);
    await runProjectTypeActions(existing(), context);
    expect(showInformationMessage).not.toHaveBeenCalledWith(expect.stringMatching(/^Switched to Local only/), "Switch back");
    expect(executeCommand).toHaveBeenCalledWith(OPEN_CHAT_COMMAND);
  });

  it("goes on to the studio when the person picks fine-tuning", async () => {
    executeCommand.mockResolvedValueOnce(true);
    showQuickPick.mockImplementationOnce(async (items: { label: string }[]) => items[1]);
    await runProjectTypeActions(existing(), context);
    expect(openExternal).not.toHaveBeenCalled();
    expect(executeCommand).not.toHaveBeenCalledWith(OPEN_CHAT_COMMAND);
  });

  it("regression: the studio opens via builderforce.openModelStudio, on its train tab", async () => {
    executeCommand.mockResolvedValueOnce(true);
    showQuickPick.mockImplementationOnce(async (items: { label: string }[]) => items[1]);
    await runProjectTypeActions(existing(), context);
    expect(executeCommand).toHaveBeenCalledWith("builderforce.openModelStudio", { tab: "train" });
  });

  it("stops when the offer is dismissed", async () => {
    executeCommand.mockResolvedValueOnce(true);
    showQuickPick.mockResolvedValueOnce(undefined);
    await runProjectTypeActions(existing(), context);
    expect(executeCommand).not.toHaveBeenCalledWith("builderforce.openModelStudio", expect.anything());
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("has a localized label for every on-device step key", () => {
    const keys = PROJECT_TYPES.flatMap((type) => (type.deviceSteps?.tryAfterPick ? [type.deviceSteps.tryAfterPick.continueLabelKey] : []));
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(PROJECT_TYPE_TEXT_KEYS, key).toContain(key);
  });
});
