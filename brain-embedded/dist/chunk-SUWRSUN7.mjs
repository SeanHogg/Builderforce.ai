// src/composerCommandRows.ts
var COMPOSER_COMMAND_META_KEY = "composerCommand";
function composerCommandMetadata(row) {
  return JSON.stringify({
    [COMPOSER_COMMAND_META_KEY]: row.kind,
    ...row.jobId ? { jobId: row.jobId } : {},
    ...row.reply !== void 0 ? { reply: row.reply } : {}
  });
}
function parseComposerCommandRow(msg) {
  if (!msg.metadata || !msg.metadata.includes(COMPOSER_COMMAND_META_KEY)) return null;
  let meta;
  try {
    meta = JSON.parse(msg.metadata);
  } catch {
    return null;
  }
  if (typeof meta !== "object" || meta === null) return null;
  const record = meta;
  const kind = record[COMPOSER_COMMAND_META_KEY];
  if (kind !== "input" && kind !== "reply") return null;
  return {
    kind,
    ...typeof record.jobId === "string" ? { jobId: record.jobId } : {},
    ...record.reply !== void 0 ? { reply: record.reply } : {}
  };
}
function isComposerCommandMessage(msg) {
  return parseComposerCommandRow(msg) !== null;
}

export {
  COMPOSER_COMMAND_META_KEY,
  composerCommandMetadata,
  parseComposerCommandRow,
  isComposerCommandMessage
};
//# sourceMappingURL=chunk-SUWRSUN7.mjs.map