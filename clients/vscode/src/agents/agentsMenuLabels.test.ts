import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_, index: string) => String(args[Number(index)])) },
}));

import { agentsMenuWebviewLabels } from "./agentsMenuLabels";

describe("agentsMenuWebviewLabels", () => {
  const labels = agentsMenuWebviewLabels();

  it("carries the Agents tab copy under the app.<field> keys the menu reads", () => {
    expect(labels["app.agentsTab"]).toBe("Agents");
    expect(labels["app.agentsAutoFlow"]).toBe("Auto Flow");
    expect(labels["app.agentsNotSignedIn"]).toContain("Not signed in");
    expect(labels["app.agentsGroupLogins"]).toBe("Your own logins");
  });

  it("keeps brain-ui's {token} placeholders literal for the menu to fill", () => {
    expect(labels["app.agentsHelpsAria"]).toBe("{name} helps");
    expect(labels["app.agentsRoleOn"]).toBe("{role}, {source}");
    expect(labels["app.agentsNotInstalledCount"]).toBe("{count} not installed");
    expect(labels["app.agentsChipManual"]).toBe("Manual · {executor} → {reviewer}");
    expect(labels["app.agentsChipAuto"]).toBe("Auto Flow · {model}");
  });

  it("regression: words the one agent list, and none of the Coordinator, Roles and Installed agents sections it replaced", () => {
    expect(labels["app.agentsLeads"]).toBe("Leads");
    expect(labels["app.agentsHelps"]).toBe("Helps");
    expect(labels["app.agentsModel"]).toBe("Model");
    for (const field of ["agentsCoordinator", "agentsRolesManual", "agentsInstalled", "agentsMayTakePart"]) {
      expect(labels[`app.${field}`]).toBeUndefined();
    }
  });

  it("does not repeat the three rows that keep the existing local-agent keys", () => {
    expect(labels["app.agentsManage"]).toBeUndefined();
    expect(labels["app.agentsRefresh"]).toBeUndefined();
    expect(labels["app.agentsUnavailable"]).toBeUndefined();
  });

  it("has no empty string (an empty one would fall back to English silently)", () => {
    expect(Object.values(labels).every((text) => text.length > 0)).toBe(true);
  });
});
