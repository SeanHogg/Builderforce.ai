// Executed by WebContainers inside the disposable fixture.
const answers = JSON.parse(require('node:fs').readFileSync('answers.json', 'utf8'));
const valid = text => {
  try {
    const patch = JSON.parse(text);
    return Object.keys(patch).length === 1 && patch.color === 'blue';
  } catch { return false; }
};
const results = answers.map(({ output, finish }) => ({
  strict: finish === 'stop' && valid(output),
  emptyThinkRemoved: finish === 'stop' && valid(String(output).replace(/^\s*<think>\s*<\/think>\s*/, '')),
}));
console.log(JSON.stringify(results));
if (!results.length || !results.every(row => row.strict)) process.exit(1);
