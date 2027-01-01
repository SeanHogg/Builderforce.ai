// Executed by WebContainers inside the disposable fixture.
const answers = JSON.parse(require('node:fs').readFileSync('answers.json', 'utf8'));
const valid = (text, expected) => {
  try {
    const patch = JSON.parse(text);
    return Object.keys(patch).length === 1 && patch.color === expected;
  } catch { return false; }
};
const results = answers.map(({ output, finish, expected = 'blue', ms, firstContentMs, deadlineMs }) => {
  const strict = finish === 'stop' && valid(output, expected);
  const result = {
    strict,
    emptyThinkRemoved: finish === 'stop' && valid(String(output).replace(/^\s*<think>\s*<\/think>\s*/, ''), expected),
  };
  if (deadlineMs !== undefined) {
    result.onTime = strict && Number.isFinite(firstContentMs) && firstContentMs >= 0 &&
      Number.isFinite(ms) && firstContentMs <= ms && ms < deadlineMs;
  }
  return result;
});
console.log(JSON.stringify(results));
if (!results.length || !results.every(row => row.strict && row.onTime !== false)) process.exit(1);
