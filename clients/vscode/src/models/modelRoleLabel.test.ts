import { describe, expect, it, vi } from "vitest";

const t = vi.hoisted(() => vi.fn((message: string) => `«${message}»`));
vi.mock("vscode", () => ({ l10n: { t } }));

import { modelRoleLabel } from "./modelRoleLabel";

/** `MODEL_ROLES` (`@builderforce/agent-tools`), spelled out: a new role must be added here and to the label table. */
const ROLES = ["plan", "code", "review", "verify", "explore", "chat", "utility"];

describe("modelRoleLabel", () => {
  it("regression: every model role reads as a translated label (through l10n), never its raw id", () => {
    for (const role of ROLES) expect(modelRoleLabel(role)).toMatch(/^«.+»$/);
    expect(modelRoleLabel("plan")).toBe("«planning»");
    expect(modelRoleLabel("code")).toBe("«coding»");
    expect(modelRoleLabel("review")).toBe("«code review»");
  });

  it("an unknown role reads as its id", () => {
    expect(modelRoleLabel("design")).toBe("design");
  });
});
