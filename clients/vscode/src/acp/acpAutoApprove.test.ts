import { describe, expect, it } from "vitest";
import type { PermissionOption } from "@agentclientprotocol/sdk";
import { autoApproveResponse, permissionResponseFor } from "./acpTurnMapping";

const ALWAYS: PermissionOption = { optionId: "always", kind: "allow_always", name: "Always" };
const ONCE: PermissionOption = { optionId: "once", kind: "allow_once", name: "Once" };
const NO: PermissionOption = { optionId: "no", kind: "reject_once", name: "No" };

describe("autoApproveResponse", () => {
  it("selects allow_once when offered, whatever the option order", () => {
    expect(autoApproveResponse([ALWAYS, ONCE, NO])).toEqual({ outcome: { outcome: "selected", optionId: "once" } });
  });

  it("never falls back to allow_always, a persistent grant the person did not give", () => {
    expect(autoApproveResponse([NO, ALWAYS])).toEqual({ outcome: { outcome: "cancelled" } });
  });

  it("answers cancelled when no allow option was offered", () => {
    expect(autoApproveResponse([NO])).toEqual({ outcome: { outcome: "cancelled" } });
    expect(autoApproveResponse([])).toEqual({ outcome: { outcome: "cancelled" } });
  });
});

describe("a confirm card's answer", () => {
  it("is allow_once for ok and reject_once otherwise, through the one modal mapping", () => {
    expect(permissionResponseFor("apply", [ONCE, NO])).toEqual({ outcome: { outcome: "selected", optionId: "once" } });
    expect(permissionResponseFor("skip", [ONCE, NO])).toEqual({ outcome: { outcome: "selected", optionId: "no" } });
  });
});
