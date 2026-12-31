import fs from "node:fs";
import JSON5 from "json5";

export type SessionEntryLike = {
  sessionId?: string;
  updatedAt?: number;
} & Record<string, unknown>;

export function safeReadDir(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

export function existsDir(dir: string): boolean {
  try {
    return fs.existsSync(dir) && fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

export function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

export function fileExists(p: string): boolean {
  try {
    return fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/**
 * What Baileys' `useMultiFileAuthState` keeps in an auth folder: `creds.json`, one file per key record, and beside
 * each the `.bak` (previous content) and `.tmp` (unfinished write) of Baileys 7.1 and later. A `.bak` left behind is
 * read as the record itself, so whoever clears or moves the login must take it along.
 *
 * `lid-mapping-*` is left out on purpose: it is a phone-number directory that every account may read from this folder.
 */
const WHATSAPP_AUTH_FILE =
  /^(creds|(app-state-sync|device-list|identity-key|message-secret|pre-key|sender-key|session|tctoken)-.*)\.json(\.bak|\.tmp)?$/;

/** Whether `name` in the shared credentials folder belongs to a WhatsApp login (and is not, say, `oauth.json`). */
export function isLegacyWhatsAppAuthFile(name: string): boolean {
  return WHATSAPP_AUTH_FILE.test(name);
}

export function readSessionStoreJson5(storePath: string): {
  store: Record<string, SessionEntryLike>;
  ok: boolean;
} {
  try {
    const raw = fs.readFileSync(storePath, "utf-8");
    const parsed = JSON5.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { store: parsed as Record<string, SessionEntryLike>, ok: true };
    }
  } catch {
    // error-logging: unreadable/invalid store returns ok:false to caller
  }
  return { store: {}, ok: false };
}
