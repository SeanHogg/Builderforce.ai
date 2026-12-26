import { runZca } from "./zca.js";

export type ZalouserSendOptions = {
  profile?: string;
  mediaUrl?: string;
  caption?: string;
  isGroup?: boolean;
};

export type ZalouserSendResult = {
  ok: boolean;
  messageId?: string;
  error?: string;
};

type MediaCommand = "image" | "video" | "voice";

export async function sendMessageZalouser(
  threadId: string,
  text: string,
  options: ZalouserSendOptions = {},
): Promise<ZalouserSendResult> {
  if (!threadId?.trim()) {
    return { ok: false, error: "No threadId provided" };
  }

  // Handle media sending
  if (options.mediaUrl) {
    return sendMediaZalouser(threadId, options.mediaUrl, {
      ...options,
      caption: text || options.caption,
    });
  }

  return runSendCommand(["send", threadId.trim(), text.slice(0, 2000)], options, "message");
}

async function sendMediaZalouser(
  threadId: string,
  mediaUrl: string,
  options: ZalouserSendOptions,
): Promise<ZalouserSendResult> {
  if (!mediaUrl?.trim()) {
    return { ok: false, error: "No media URL provided" };
  }

  // Determine media type from URL
  const lowerUrl = mediaUrl.toLowerCase();
  let command: MediaCommand = "image";
  if (lowerUrl.match(/\.(mp4|mov|avi|webm)$/)) {
    command = "video";
  } else if (lowerUrl.match(/\.(mp3|wav|ogg|m4a)$/)) {
    command = "voice";
  }
  return runSendCommand(mediaArgs(command, threadId, mediaUrl, options.caption), options, command);
}

export async function sendImageZalouser(
  threadId: string,
  imageUrl: string,
  options: ZalouserSendOptions = {},
): Promise<ZalouserSendResult> {
  return runSendCommand(mediaArgs("image", threadId, imageUrl, options.caption), options, "image");
}

export async function sendLinkZalouser(
  threadId: string,
  url: string,
  options: ZalouserSendOptions = {},
): Promise<ZalouserSendResult> {
  return runSendCommand(["link", threadId.trim(), url.trim()], options, "link");
}

function mediaArgs(
  command: MediaCommand,
  threadId: string,
  mediaUrl: string,
  caption?: string,
): string[] {
  const args = [command, threadId.trim(), "-u", mediaUrl.trim()];
  if (caption) {
    args.push("-m", caption.slice(0, 2000));
  }
  return args;
}

/** Runs one `zca msg …` command; `kind` names what was sent in the fallback error. */
async function runSendCommand(
  msgArgs: string[],
  options: ZalouserSendOptions,
  kind: string,
): Promise<ZalouserSendResult> {
  const profile = options.profile || process.env.ZCA_PROFILE || "default";
  const args = ["msg", ...msgArgs, ...(options.isGroup ? ["-g"] : [])];
  try {
    const result = await runZca(args, { profile });
    if (result.ok) {
      return { ok: true, messageId: extractMessageId(result.stdout) };
    }
    return { ok: false, error: result.stderr || `Failed to send ${kind}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function extractMessageId(stdout: string): string | undefined {
  // Try to extract message ID from output
  const match = stdout.match(/message[_\s]?id[:\s]+(\S+)/i);
  if (match) {
    return match[1];
  }
  // Return first word if it looks like an ID
  const firstWord = stdout.trim().split(/\s+/)[0];
  if (firstWord && /^[a-zA-Z0-9_-]+$/.test(firstWord)) {
    return firstWord;
  }
  return undefined;
}
