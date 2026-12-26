import type { BuilderForceAgentsConfig } from "@seanhogg/builderforce-agents/plugin-sdk";
import { resolveFeishuAccount } from "./accounts.js";
import { createFeishuClient } from "./client.js";
import { assertFeishuMessageApiSuccess, toFeishuSendResult } from "./send-result.js";
import { normalizeFeishuTarget, resolveReceiveIdType } from "./targets.js";

type FeishuRecipient = {
  client: ReturnType<typeof createFeishuClient>;
  receiveId: string;
  receiveIdType: ReturnType<typeof resolveReceiveIdType>;
};

/** Resolves the client and receive id for a send. Throws when either is unusable. */
export function resolveFeishuRecipient(params: {
  cfg: BuilderForceAgentsConfig;
  to: string;
  accountId?: string;
}): FeishuRecipient {
  const { cfg, to, accountId } = params;
  const account = resolveFeishuAccount({ cfg, accountId });
  if (!account.configured) {
    throw new Error(`Feishu account "${account.accountId}" not configured`);
  }

  const client = createFeishuClient(account);
  const receiveId = normalizeFeishuTarget(to);
  if (!receiveId) {
    throw new Error(`Invalid Feishu target: ${to}`);
  }
  return { client, receiveId, receiveIdType: resolveReceiveIdType(receiveId) };
}

/** Sends already-encoded content, as a reply when `replyToMessageId` is set. */
export async function deliverFeishuMessage(
  recipient: FeishuRecipient,
  message: {
    content: string;
    msgType: string;
    replyToMessageId?: string;
    /** Names the message in errors, e.g. "Feishu image" gives "Feishu image send failed". */
    label: string;
  },
): Promise<ReturnType<typeof toFeishuSendResult>> {
  const { client, receiveId, receiveIdType } = recipient;
  const { content, msgType, replyToMessageId, label } = message;

  if (replyToMessageId) {
    const response = await client.im.message.reply({
      path: { message_id: replyToMessageId },
      data: { content, msg_type: msgType },
    });
    assertFeishuMessageApiSuccess(response, `${label} reply failed`);
    return toFeishuSendResult(response, receiveId);
  }

  const response = await client.im.message.create({
    params: { receive_id_type: receiveIdType },
    data: { receive_id: receiveId, content, msg_type: msgType },
  });
  assertFeishuMessageApiSuccess(response, `${label} send failed`);
  return toFeishuSendResult(response, receiveId);
}
