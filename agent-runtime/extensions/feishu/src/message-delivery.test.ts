import type { BuilderForceAgentsConfig } from "@seanhogg/builderforce-agents/plugin-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createMock = vi.hoisted(() => vi.fn());
const replyMock = vi.hoisted(() => vi.fn());
const resolveFeishuAccountMock = vi.hoisted(() => vi.fn());

vi.mock("./client.js", () => ({
  createFeishuClient: () => ({ im: { message: { create: createMock, reply: replyMock } } }),
}));
vi.mock("./accounts.js", () => ({ resolveFeishuAccount: resolveFeishuAccountMock }));

import { sendFileFeishu, sendImageFeishu } from "./media.js";
import { sendCardFeishu } from "./send.js";

const cfg = {} as BuilderForceAgentsConfig;

describe("feishu message delivery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveFeishuAccountMock.mockReturnValue({ configured: true, accountId: "main" });
    createMock.mockResolvedValue({ code: 0, data: { message_id: "m1" } });
    replyMock.mockResolvedValue({ code: 0, data: { message_id: "r1" } });
  });

  it("regression: creates each kind of message with its own type and content", async () => {
    await expect(sendImageFeishu({ cfg, to: "chat:oc_1", imageKey: "img" })).resolves.toEqual({
      messageId: "m1",
      chatId: "oc_1",
    });
    await sendFileFeishu({ cfg, to: "ou_1", fileKey: "f" });
    await sendCardFeishu({ cfg, to: "bob", card: { a: 1 } });
    expect(createMock.mock.calls.map(([request]) => request)).toEqual([
      {
        params: { receive_id_type: "chat_id" },
        data: { receive_id: "oc_1", content: '{"image_key":"img"}', msg_type: "image" },
      },
      {
        params: { receive_id_type: "open_id" },
        data: { receive_id: "ou_1", content: '{"file_key":"f"}', msg_type: "file" },
      },
      {
        params: { receive_id_type: "user_id" },
        data: { receive_id: "bob", content: '{"a":1}', msg_type: "interactive" },
      },
    ]);
  });

  it("replies when a message id is given", async () => {
    const sent = await sendImageFeishu({
      cfg,
      to: "oc_1",
      imageKey: "img",
      replyToMessageId: "om_1",
    });
    expect(sent.messageId).toBe("r1");
    expect(replyMock).toHaveBeenCalledWith({
      path: { message_id: "om_1" },
      data: { content: '{"image_key":"img"}', msg_type: "image" },
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("regression: names the message kind in API errors", async () => {
    createMock.mockResolvedValue({ code: 9, msg: "nope" });
    replyMock.mockResolvedValue({ code: 9 });
    await expect(sendImageFeishu({ cfg, to: "oc_1", imageKey: "i" })).rejects.toThrow(
      "Feishu image send failed: nope",
    );
    await expect(
      sendFileFeishu({ cfg, to: "oc_1", fileKey: "f", msgType: "media", replyToMessageId: "om" }),
    ).rejects.toThrow("Feishu file reply failed: code 9");
    await expect(sendCardFeishu({ cfg, to: "oc_1", card: {} })).rejects.toThrow(
      "Feishu card send failed: nope",
    );
  });

  it("rejects an unconfigured account and an empty target", async () => {
    await expect(sendImageFeishu({ cfg, to: "chat:", imageKey: "i" })).rejects.toThrow(
      "Invalid Feishu target: chat:",
    );
    resolveFeishuAccountMock.mockReturnValue({ configured: false, accountId: "main" });
    await expect(sendImageFeishu({ cfg, to: "oc_1", imageKey: "i" })).rejects.toThrow(
      'Feishu account "main" not configured',
    );
  });
});
