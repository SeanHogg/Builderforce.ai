import { beforeEach, describe, expect, it, vi } from "vitest";

let saved: string | undefined;
const update = vi.fn(async (_key: string, value: string) => {
  saved = value;
});

vi.mock("vscode", () => ({
  workspace: { getConfiguration: () => ({ inspect: () => ({ globalValue: saved }), update: (key: string, value: string) => update(key, value) }) },
  ConfigurationTarget: { Global: 1 },
}));

import { inferenceModeState, onDidChangeInferenceMode, setInferenceMode, setSessionInferenceMode } from "./inferenceModeSetting";

beforeEach(() => {
  saved = "hybrid";
  update.mockClear();
  setSessionInferenceMode(undefined);
});

describe("a session-only inference mode", () => {
  it("applies now, tells listeners, and never writes the setting", () => {
    const heard: string[] = [];
    const sub = onDidChangeInferenceMode((state) => heard.push(state.mode));
    setSessionInferenceMode("local-only");
    sub.dispose();
    expect(inferenceModeState().mode).toBe("local-only");
    expect(heard).toEqual(["local-only"]);
    expect(update).not.toHaveBeenCalled();
  });

  it("ending it restores the saved mode exactly", () => {
    setSessionInferenceMode("local-only");
    setSessionInferenceMode(undefined);
    expect(inferenceModeState()).toMatchObject({ mode: "hybrid", chosen: true });
  });

  it("regression: a real choice ends the session mode", async () => {
    setSessionInferenceMode("local-only");
    await setInferenceMode("specific");
    expect(update).toHaveBeenCalledWith("inferenceMode", "specific");
    expect(inferenceModeState().mode).toBe("specific");
  });
});
