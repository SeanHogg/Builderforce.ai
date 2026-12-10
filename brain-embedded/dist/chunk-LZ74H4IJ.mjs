// src/composerCommands/reply.ts
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
function isHelpChoice(value) {
  return isRecord(value) && typeof value.value === "string" && (value.label === void 0 || typeof value.label === "string");
}
function isHelpParam(value) {
  return isRecord(value) && typeof value.name === "string" && (value.openHint === void 0 || typeof value.openHint === "string") && (value.open === void 0 || typeof value.open === "boolean") && (value.choices === void 0 || Array.isArray(value.choices) && value.choices.every(isHelpChoice));
}
function isHelpEntry(value) {
  if (!isRecord(value)) return false;
  const availability = value.availability;
  const availabilityOk = isRecord(availability) && (availability.ok === true || availability.ok === false && typeof availability.reason === "string");
  return typeof value.id === "string" && typeof value.syntax === "string" && typeof value.description === "string" && typeof value.example === "string" && typeof value.insertText === "string" && typeof value.runnable === "boolean" && Array.isArray(value.args) && value.args.every(isHelpParam) && Array.isArray(value.flags) && value.flags.every(isHelpParam) && availabilityOk;
}
function isComposerReply(value) {
  if (!isRecord(value)) return false;
  if (value.kind === "help") {
    const help = value.help;
    return isRecord(help) && Array.isArray(help.entries) && help.entries.every(isHelpEntry) && (help.unknown === void 0 || typeof help.unknown === "string") && (value.lines === void 0 || isStringArray(value.lines));
  }
  if (value.kind !== "text") return false;
  if (value.tone !== "info" && value.tone !== "error" || !isStringArray(value.lines)) return false;
  if (value.link !== void 0 && typeof value.link !== "string") return false;
  if (value.refusal !== void 0 && value.refusal !== "unavailable") return false;
  if (value.actions === void 0) return true;
  return Array.isArray(value.actions) && value.actions.every((action) => isRecord(action) && typeof action.label === "string" && typeof action.command === "string");
}
function storedComposerReply(stored, liveHelp) {
  if (isRecord(stored) && stored.kind === "help" && stored.help === void 0 && liveHelp) {
    const lines = isStringArray(stored.lines) ? stored.lines : void 0;
    return { kind: "help", help: liveHelp, ...lines ? { lines } : {} };
  }
  return isComposerReply(stored) ? stored : null;
}
function replyFromContent(content) {
  return { kind: "text", tone: "info", lines: content.split("\n").filter((line) => line.trim().length > 0) };
}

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
function replyOutcome(stored) {
  const reply = storedComposerReply(stored);
  if (!reply || reply.kind !== "text" || reply.tone !== "error") return "ok";
  return reply.refusal === "unavailable" ? "unavailable" : "error";
}
function composerCommandExchanges(messages) {
  const exchanges = [];
  const byJob = /* @__PURE__ */ new Map();
  for (const message of messages) {
    const row = parseComposerCommandRow(message);
    if (!row) continue;
    const at = message.createdAt ?? null;
    if (row.kind === "input") {
      const exchange = { at, line: message.content, jobId: row.jobId ?? null, outcome: "no-reply", reply: [] };
      exchanges.push(exchange);
      if (row.jobId) byJob.set(row.jobId, exchange);
      continue;
    }
    const reply = message.content.split("\n").filter((line) => line.trim().length > 0);
    const outcome = replyOutcome(row.reply);
    const asked = row.jobId ? byJob.get(row.jobId) : void 0;
    if (asked && asked.outcome === "no-reply") Object.assign(asked, { outcome, reply });
    else exchanges.push({ at, line: null, jobId: row.jobId ?? null, outcome, reply });
  }
  return exchanges;
}

export {
  isComposerReply,
  storedComposerReply,
  replyFromContent,
  COMPOSER_COMMAND_META_KEY,
  composerCommandMetadata,
  parseComposerCommandRow,
  isComposerCommandMessage,
  composerCommandExchanges
};
//# sourceMappingURL=chunk-LZ74H4IJ.mjs.map