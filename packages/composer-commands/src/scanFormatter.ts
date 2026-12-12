/**
 * The ONE reduced ESLint formatter `/scan` runs in every host (the editor writes it into its ignored cache folder, the
 * web mounts it into the in-browser runtime), as the source of a CommonJS module — a package asset both hosts load from
 * here, never a copy.
 *
 * ESLint's own `json` formatter prints every file and message on one line, which a host that keeps only the tail of a
 * command's output (the web shell keeps 16,000 characters) cannot read once a project has more than a few dozen files. This
 * one prints ONE short line: only the files that have findings, each message reduced to what the scan shows, stopping at
 * the scan's cap — plus the TRUE totals, so the reply still reports the real number of findings and whether a fix exists.
 *
 *   { "total": 412, "fixable": true, "files": [ { "filePath": "…", "messages": [ { "ruleId", "message", "line", "fix": bool, "fatal" } ] } ] }
 */
import { SCAN_LIMIT } from "./scanReport";

/** The formatter's file name. */
export const SCAN_FORMATTER_FILE = "scan-eslint-formatter.cjs";

/** The scratch folder (workspace-relative, POSIX) every host writes the formatter into: ignored by git, never source, never saved back. */
export const SCAN_SCRATCH_DIR = ".builderforce/cache/eslint";

/** The formatter's workspace-relative path. */
export const SCAN_FORMATTER_PATH = `${SCAN_SCRATCH_DIR}/${SCAN_FORMATTER_FILE}`;

/** The most characters the formatter's one output line may reach: under the smallest tail a host keeps, with room for a warning before it. */
export const SCAN_REPORT_CHARS = 12_000;

/** The longest finding message the formatter keeps. */
const MAX_MESSAGE_CHARS = 300;

export const SCAN_FORMATTER_SOURCE = `// Written by the composer \`/scan\` command: ESLint's report reduced to a short line plus the true totals.
module.exports = function formatScan(results) {
  var total = 0, fixable = false, shown = 0, used = 40, files = [];
  results.forEach(function (result) {
    if (!result.messages.length) return;
    var kept = [], base = used + JSON.stringify(String(result.filePath)).length + 40;
    result.messages.forEach(function (m) {
      total += 1;
      if (m.fix) fixable = true;
      var item = { ruleId: m.ruleId, message: String(m.message).slice(0, ${MAX_MESSAGE_CHARS}), line: m.line, fix: Boolean(m.fix), fatal: m.fatal === true };
      var size = JSON.stringify(item).length + 1;
      if (shown < ${SCAN_LIMIT} && base + size < ${SCAN_REPORT_CHARS}) { kept.push(item); shown += 1; base += size; }
    });
    if (kept.length) { used = base; files.push({ filePath: result.filePath, messages: kept }); }
  });
  return JSON.stringify({ total: total, fixable: fixable, files: files });
};
`;
