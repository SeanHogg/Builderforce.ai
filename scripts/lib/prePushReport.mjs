/**
 * The pre-push check's verdict, kept short: it is read at the moment someone wants to push.
 *
 * OK or WARN-only: at most 6 lines. FAIL: the failing check (name, log path, re-run line), its first 5 error lines, and how
 * to skip once. Warnings never block; each is one line naming its reason and fix.
 */
const MAX_WARN_LINES = 3;
const MAX_ERROR_LINES = 5;
const MAX_ERROR_LINE_LENGTH = 200;
const logDetail = (result) => result.logPath ? `; log ${result.logPath}` : '';

/** Select matching lines when given a pattern. Otherwise prefer error lines and fall back to the first non-empty lines. */
function errorLines(output, n, pattern) {
  const lines = output.split('\n').map((l) => l.trimEnd()).filter((l) => l && !l.startsWith('$ '));
  const errorPattern = pattern ?? /error|fail|✗|✖|not ok/i;
  const errors = lines.filter((line) => {
    if (!pattern || line.length <= MAX_ERROR_LINE_LENGTH) return errorPattern.test(line);
    // A hook finding must still match after truncation, without counting a partial word as its reason.
    const excerpt = line.slice(0, MAX_ERROR_LINE_LENGTH);
    return errorPattern.test(/\s/.test(line[MAX_ERROR_LINE_LENGTH]) ? excerpt : excerpt.replace(/\S+$/, ''));
  });
  return (pattern || errors.length ? errors : lines).slice(0, n)
    .map((line) => (line.length > MAX_ERROR_LINE_LENGTH ? `${line.slice(0, MAX_ERROR_LINE_LENGTH)}...` : line));
}

/**
 * @param {{ results: object[], warnings: string[], areas: string[], seconds: number, isHook?: boolean }} run
 * @returns {{ lines: string[], failed: boolean, hookError?: string, hookWarning?: string }}
 */
export function summarize({ results, warnings, areas, seconds, isHook }) {
  const failed = results.filter((r) => r.status === 'fail');
  const warned = [...results.filter((r) => ['warn', 'timeout', 'background'].includes(r.status)).map((r) => `${r.task.name}: ${r.reason ?? r.status}`), ...warnings];
  const passed = results.filter((r) => r.status === 'pass').length;
  const lines = [`pre-push ${failed.length ? 'FAILED' : 'OK'}: ${passed}/${results.length} checks passed, ${failed.length} failed, ${warned.length} warning(s), ${seconds.toFixed(1)}s (areas: ${areas.join(', ') || 'none'})`];
  const shown = warned.slice(0, MAX_WARN_LINES).map((w) => `WARN (does not block): ${w}`);
  if (warned.length > MAX_WARN_LINES) shown.push(`WARN: +${warned.length - MAX_WARN_LINES} more warning(s); see the check logs`);
  if (!failed.length) return { lines: [...lines, ...shown].slice(0, 6), failed: false };
  const [first] = failed;
  const failureLabel = failed.map((r) => r.task.name).join(', ');
  lines.push(`FAIL ${failureLabel}${logDetail(first)}; re-run ${first.rerun}`);
  lines.push(...errorLines(first.output, MAX_ERROR_LINES).map((l) => `  ${l}`));

  const blocking = [];
  const hookDetails = [];
  const hookWarnings = [];
  if (isHook) {
    for (const result of failed) {
      const { name, hookDetailPattern } = result.task;
      if (hookDetailPattern) {
        const details = errorLines(result.output, MAX_ERROR_LINES, hookDetailPattern);
        if (!details.length) {
          hookWarnings.push(`pre-push: WARN ${name} failed without actionable details; CI will check${logDetail(result)}`);
          continue;
        }
        hookDetails.push(...details);
      }
      blocking.push(result);
    }
  }

  const hookError = blocking.length
    ? [`pre-push: push blocked by ${blocking.map((r) => r.task.name).join(', ')}${logDetail(blocking[0])}`, ...hookDetails].join('\n')
    : undefined;
  if (!isHook || hookError) lines.push('skip once: git push --no-verify or BF_SKIP_PREPUSH=1');
  return { lines, failed: true, hookError, hookWarning: hookWarnings.join('\n') || undefined };
}
