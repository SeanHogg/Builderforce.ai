import crypto from "node:crypto";
import path from "node:path";
import { postMultipartFormData } from "./multipart.js";
import {
  jsonRequest,
  requestPrivateApi,
  requireText,
  type PrivateApiRequestOpts,
} from "./private-api-request.js";

export type BlueBubblesChatOpts = PrivateApiRequestOpts;

const chatPath = (guid: string, suffix = ""): string =>
  `/api/v1/chat/${encodeURIComponent(guid)}${suffix}`;

const messagePath = (guid: string, suffix: string): string =>
  `/api/v1/message/${encodeURIComponent(guid)}${suffix}`;

/** Sends a chat presence signal; does nothing for a blank chat or without the Private API. */
async function sendChatSignal(
  chatGuid: string,
  signal: "read" | "typing",
  method: "POST" | "DELETE",
  opts: BlueBubblesChatOpts,
): Promise<void> {
  const trimmed = chatGuid.trim();
  if (!trimmed) {
    return;
  }
  await requestPrivateApi({
    opts,
    path: chatPath(trimmed, `/${signal}`),
    action: signal,
    request: { method },
  });
}

export async function markBlueBubblesChatRead(
  chatGuid: string,
  opts: BlueBubblesChatOpts = {},
): Promise<void> {
  await sendChatSignal(chatGuid, "read", "POST", opts);
}

export async function sendBlueBubblesTyping(
  chatGuid: string,
  typing: boolean,
  opts: BlueBubblesChatOpts = {},
): Promise<void> {
  await sendChatSignal(chatGuid, "typing", typing ? "POST" : "DELETE", opts);
}

/**
 * Edit a message via BlueBubbles API.
 * Requires macOS 13 (Ventura) or higher with Private API enabled.
 */
export async function editBlueBubblesMessage(
  messageGuid: string,
  newText: string,
  opts: BlueBubblesChatOpts & { partIndex?: number; backwardsCompatMessage?: string } = {},
): Promise<void> {
  const guid = requireText(messageGuid, "edit", "messageGuid");
  const text = requireText(newText, "edit", "newText");
  await requestPrivateApi({
    opts,
    path: messagePath(guid, "/edit"),
    action: "edit",
    feature: "edit",
    request: jsonRequest("POST", {
      editedMessage: text,
      backwardsCompatibilityMessage: opts.backwardsCompatMessage ?? `Edited to: ${text}`,
      partIndex: typeof opts.partIndex === "number" ? opts.partIndex : 0,
    }),
  });
}

/**
 * Unsend (retract) a message via BlueBubbles API.
 * Requires macOS 13 (Ventura) or higher with Private API enabled.
 */
export async function unsendBlueBubblesMessage(
  messageGuid: string,
  opts: BlueBubblesChatOpts & { partIndex?: number } = {},
): Promise<void> {
  const guid = requireText(messageGuid, "unsend", "messageGuid");
  await requestPrivateApi({
    opts,
    path: messagePath(guid, "/unsend"),
    action: "unsend",
    feature: "unsend",
    request: jsonRequest("POST", {
      partIndex: typeof opts.partIndex === "number" ? opts.partIndex : 0,
    }),
  });
}

/**
 * Rename a group chat via BlueBubbles API.
 */
export async function renameBlueBubblesChat(
  chatGuid: string,
  displayName: string,
  opts: BlueBubblesChatOpts = {},
): Promise<void> {
  const guid = requireText(chatGuid, "rename", "chatGuid");
  await requestPrivateApi({
    opts,
    path: chatPath(guid),
    action: "rename",
    feature: "renameGroup",
    request: jsonRequest("PUT", { displayName }),
  });
}

async function changeParticipant(
  action: "addParticipant" | "removeParticipant",
  chatGuid: string,
  address: string,
  opts: BlueBubblesChatOpts,
): Promise<void> {
  const guid = requireText(chatGuid, action, "chatGuid");
  const participant = requireText(address, action, "address");
  await requestPrivateApi({
    opts,
    path: chatPath(guid, "/participant"),
    action,
    feature: action,
    request: jsonRequest(action === "addParticipant" ? "POST" : "DELETE", {
      address: participant,
    }),
  });
}

/**
 * Add a participant to a group chat via BlueBubbles API.
 */
export async function addBlueBubblesParticipant(
  chatGuid: string,
  address: string,
  opts: BlueBubblesChatOpts = {},
): Promise<void> {
  await changeParticipant("addParticipant", chatGuid, address, opts);
}

/**
 * Remove a participant from a group chat via BlueBubbles API.
 */
export async function removeBlueBubblesParticipant(
  chatGuid: string,
  address: string,
  opts: BlueBubblesChatOpts = {},
): Promise<void> {
  await changeParticipant("removeParticipant", chatGuid, address, opts);
}

/**
 * Leave a group chat via BlueBubbles API.
 */
export async function leaveBlueBubblesChat(
  chatGuid: string,
  opts: BlueBubblesChatOpts = {},
): Promise<void> {
  const guid = requireText(chatGuid, "leaveChat", "chatGuid");
  await requestPrivateApi({
    opts,
    path: chatPath(guid, "/leave"),
    action: "leaveChat",
    feature: "leaveGroup",
    request: { method: "POST" },
  });
}

/**
 * Set a group chat's icon/photo via BlueBubbles API.
 * Requires Private API to be enabled.
 */
export async function setGroupIconBlueBubbles(
  chatGuid: string,
  buffer: Uint8Array,
  filename: string,
  opts: BlueBubblesChatOpts & { contentType?: string } = {},
): Promise<void> {
  const guid = requireText(chatGuid, "setGroupIcon", "chatGuid");
  if (!buffer || buffer.length === 0) {
    throw new Error("BlueBubbles setGroupIcon requires image buffer");
  }

  // Build multipart form-data
  const boundary = `----BlueBubblesFormBoundary${crypto.randomUUID().replace(/-/g, "")}`;
  const parts: Uint8Array[] = [];
  const encoder = new TextEncoder();

  // Sanitize filename to prevent multipart header injection (CWE-93)
  const safeFilename = path.basename(filename).replace(/[\r\n"\\]/g, "_") || "icon.png";

  // Add file field named "icon" as per API spec
  parts.push(encoder.encode(`--${boundary}\r\n`));
  parts.push(
    encoder.encode(`Content-Disposition: form-data; name="icon"; filename="${safeFilename}"\r\n`),
  );
  parts.push(
    encoder.encode(`Content-Type: ${opts.contentType ?? "application/octet-stream"}\r\n\r\n`),
  );
  parts.push(buffer);
  parts.push(encoder.encode("\r\n"));

  // Close multipart body
  parts.push(encoder.encode(`--${boundary}--\r\n`));

  await requestPrivateApi({
    opts,
    path: chatPath(guid, "/icon"),
    action: "setGroupIcon",
    feature: "setGroupIcon",
    request: (url) =>
      postMultipartFormData({
        url,
        boundary,
        parts,
        timeoutMs: opts.timeoutMs ?? 60_000, // longer timeout for file uploads
      }),
  });
}
