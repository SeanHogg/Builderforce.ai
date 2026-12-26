import type { SignalKeyStore } from "@whiskeysockets/baileys";

/** Baileys' record of the secret inside each message it sends or receives: one file per message, with no age limit. */
const MESSAGE_SECRET = "message-secret";

/**
 * The key store without message secrets: none is written, and none is found.
 *
 * Baileys keeps the latest 1,024 in memory itself and reads older ones only to decrypt a poll vote, an event response,
 * an encrypted reaction, edit or comment, or a reply of Meta AI. We handle no event the first four become. A comment or
 * a Meta AI reply arrives as a message: one to a message from before a restart is not decrypted, and so not answered.
 * Ordinary messages, replies, reactions, edits and deletes carry no such secret.
 */
export function withoutMessageSecrets(keys: SignalKeyStore): SignalKeyStore {
  return {
    ...keys,
    get: async (type, ids) => (type === MESSAGE_SECRET ? {} : keys.get(type, ids)),
    set: async ({ [MESSAGE_SECRET]: _secrets, ...kept }) => {
      if (Object.keys(kept).length > 0) {
        await keys.set(kept);
      }
    },
  };
}
