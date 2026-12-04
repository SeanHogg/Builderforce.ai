import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestPermissionRequest } from "@agentclientprotocol/sdk";

const confirmToolCall = vi.hoisted(() => vi.fn());
vi.mock("../chat/confirmToolCall", () => ({ confirmToolCall }));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

import { modalPermissions } from "./modalPermissions";

const REQUEST = {
  sessionId: "s1",
  toolCall: { toolCallId: "t1", title: "Edit src/a.ts" },
  options: [
    { optionId: "once", kind: "allow_once", name: "Allow" },
    { optionId: "no", kind: "reject_once", name: "Reject" },
  ],
} as unknown as RequestPermissionRequest;

beforeEach(() => confirmToolCall.mockReset());

describe("modalPermissions", () => {
  it("regression: the native chat's acp transport still asks the modal and answers with the matching option", async () => {
    confirmToolCall.mockResolvedValueOnce("apply");
    await expect(modalPermissions(REQUEST)).resolves.toEqual({ outcome: { outcome: "selected", optionId: "once" } });
    expect(confirmToolCall).toHaveBeenCalledWith({ label: "Edit src/a.ts" });

    confirmToolCall.mockResolvedValueOnce("skip");
    await expect(modalPermissions(REQUEST)).resolves.toEqual({ outcome: { outcome: "selected", optionId: "no" } });

    confirmToolCall.mockResolvedValueOnce("cancelled");
    await expect(modalPermissions(REQUEST)).resolves.toEqual({ outcome: { outcome: "cancelled" } });
  });
});
