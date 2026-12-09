// Runs inside the workspace ESLint process. Only send fields the scan report uses.
module.exports = function formatScan(files) {
  return JSON.stringify(files.map(({ filePath, messages }) => ({
    filePath,
    messages: messages.map(({ ruleId, line, message, fix, fatal }) => ({
      ruleId, line, message, fix: Boolean(fix), fatal,
    })),
  })));
};
