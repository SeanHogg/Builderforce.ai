/** scan-codebase's finding snippets: the source line a finding points at, with any secret on it masked. */

/**
 * A value keeps at most its first 4 characters, and never more than half of itself, so a short secret is not shown whole.
 * A leading quote is kept so the snippet still reads as a string literal.
 */
const maskValue = (value: string) => {
  const [, quote = '', body = ''] = value.match(/^(["'`]?)([\s\S]*)$/) ?? [];
  if (!body) return value;
  return `${quote}${body.slice(0, Math.min(4, Math.floor(body.length / 2)))}…`;
};

/** A line that assigns a credential (`password = …`, `apiKey: …`, `TOKEN := …`): everything after the operator is the value. */
const CREDENTIAL_ASSIGNMENT = /^(.*?(?:password|passwd|secret|token|api[_-]?key|private[_-]?key)[\w-]*["'\]]?\s*(?::=|=|:)\s*)(.*)$/i;
/** Any assignment: a secret finding's value is whatever follows the first `:=`, `=` or `:`. */
const ANY_ASSIGNMENT = /^(.*?(?::=|=|:)\s*)(.*)$/;

/**
 * A finding's snippet never carries a secret. A credential-assignment line (any analyzer) and every secret finding mask the
 * whole value after its first 4 characters; a secret line with no assignment masks every string literal and token-like run.
 */
export const maskSnippet = (line: string, secret: boolean) => {
  const credential = line.match(CREDENTIAL_ASSIGNMENT);
  if (credential?.[2]) return `${credential[1]}${maskValue(credential[2])}`;
  if (!secret) return line;
  const assigned = line.match(ANY_ASSIGNMENT);
  if (assigned?.[2]) return `${assigned[1]}${maskValue(assigned[2])}`;
  return line
    .replace(/(["'`])([^"'`]+)\1/g, (_, q, body) => `${maskValue(`${q}${body}`)}${q}`)
    .replace(/[^\s"'`]{8,}/g, (t) => maskValue(t));
};

/** A run-delta rule that reports a secret (`secret-added`): its snippet is the line holding it, so it is masked like code-shield's. */
export const isSecretRule = (ruleId: string) => /secret/i.test(ruleId ?? '');

/** Line `line` (1-based) of the scanned text at `path`, trimmed to 200 characters; '' when either is unknown. */
export const lineSnippet = (texts: ReadonlyMap<string, string>, path: string, line?: number | null) => {
  const text = texts.get(path);
  if (!text || !line) return '';
  return (text.split('\n')[line - 1] ?? '').trim().slice(0, 200);
};
