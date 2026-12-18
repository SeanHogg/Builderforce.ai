import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SECRET_PATTERNS,
  SECRET_SHAPES,
  compileSecretPattern,
  findSecretShapes,
  isBenignKey,
  isSecretKey,
  maskTail,
  maskToken,
  redactDeep,
  redactJsonText,
  redactMatch,
  redactSecrets,
  redactText,
  redactThenCap,
  secretPatternSources,
} from './index.js';

// Fake credentials are assembled from parts so no secret scanner mistakes a fixture for a leak.
const j = (...parts: string[]): string => parts.join('');

interface ShapeCase {
  id: string;
  /** The token itself (group 1 of the shape). */
  token: string;
  /** A realistic positive sample (the token embedded in prose / a URL). */
  text: string;
  /** A near miss that must NOT trigger this shape. */
  miss: string;
}

const tg = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw';
const SHAPE_CASES: ShapeCase[] = [
  { id: 'openai-key', token: j('sk-', 'proj-', 'A1b2C3d4E5f6G7h8I9j0'), text: '', miss: 'install sk-learn-components now' },
  { id: 'github-token', token: j('ghp_', 'A1b2C3d4E5f6G7h8I9j0K1l2'), text: '', miss: 'ghp_short' },
  { id: 'github-pat', token: j('github_pat_', '11ABCDEFG0abcdefghij_klmnopqrstuv'), text: '', miss: 'github_pat_abc' },
  { id: 'slack-token', token: j('xoxb-', '123456789012-abcdefghij'), text: '', miss: 'xoxb-123' },
  { id: 'slack-rotating-token', token: j('xoxe-', '1-AbCdEf1234567890'), text: '', miss: 'xoxe-1' },
  { id: 'slack-app-token', token: j('xapp-', '1-A0123456789-abcdef'), text: '', miss: 'xapp-1' },
  { id: 'groq-key', token: j('gsk_', 'AbCdEfGhIjKlMnOp'), text: '', miss: 'gsk_abc' },
  { id: 'google-api-key', token: j('AIza', 'SyA1b2C3d4E5f6G7h8I9j0K1l2'), text: '', miss: 'AIza123' },
  { id: 'google-oauth-token', token: j('ya29.', 'a0AfH6SMBx1234567890abcd'), text: '', miss: 'ya29.short' },
  { id: 'google-client-secret', token: j('GOCSPX-', 'AbCdEfGhIjKlMnOpQrStUv'), text: '', miss: 'GOCSPX-abc' },
  { id: 'perplexity-key', token: j('pplx-', 'abcdef1234567890'), text: '', miss: 'pplx-abc' },
  { id: 'npm-token', token: j('npm_', 'AbCdEf1234567890xyz'), text: '', miss: 'run npm_run_all' },
  { id: 'aws-access-key', token: j('AKIA', 'IOSFODNN7EXAMPLE'), text: '', miss: 'AKIAIOSFODNN7EXAMPL' },
  { id: 'stripe-key', token: j('sk_', 'live_', '4eC39HqLyjWDarjtT1zdp7dc'), text: '', miss: 'sk_live_abc' },
  { id: 'stripe-webhook-secret', token: j('whsec_', 'abcdefgh12345678'), text: '', miss: 'whsec_abc' },
  { id: 'gitlab-token', token: j('glpat-', 'abcdefghij0123456789'), text: '', miss: 'glpat-short' },
  { id: 'huggingface-token', token: j('hf_', 'AbCdEfGhIjKlMnOpQrStUvWx'), text: '', miss: 'hf_hub_download' },
  { id: 'sendgrid-key', token: j('SG.', 'abcdefghijklmnop', '.', 'qrstuvwxyz012345'), text: '', miss: 'SG.short.val' },
  { id: 'builderforce-key', token: j('bfk_', 'a1b2c3d4e5f6a7b8'), text: '', miss: 'bfi_unavailable' },
  { id: 'jwt', token: j('eyJhbGciOiJIUzI1NiJ9', '.', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', '.', 'abcdefghijklmnop'), text: '', miss: 'eyJ.abc.def' },
  { id: 'telegram-bot-token', token: tg, text: '', miss: '123456:short' },
].map((c) => ({ ...c, text: `found ${c.token} in the log` }));

describe('SECRET_SHAPES registry', () => {
  it('has unique ids, global regexes and a label for every shape', () => {
    const ids = SECRET_SHAPES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SECRET_SHAPES) {
      expect(s.re.flags).toContain('g');
      expect(s.label.length).toBeGreaterThan(0);
    }
  });

  it('every id in the registry except the two special-cased ones has a positive/negative case here', () => {
    const covered = new Set([...SHAPE_CASES.map((c) => c.id), 'private-key', 'telegram-bot-url']);
    expect(SECRET_SHAPES.map((s) => s.id).filter((id) => !covered.has(id))).toEqual([]);
  });

  it('DEFAULT_SECRET_PATTERNS contains every shape, marked known', () => {
    for (const s of SECRET_SHAPES) {
      const p = DEFAULT_SECRET_PATTERNS.find((x) => x.id === s.id);
      expect(p, s.id).toBeDefined();
      expect(p!.known).toBe(true);
    }
  });
});

describe.each(SHAPE_CASES)('shape $id', ({ id, token, text, miss }) => {
  it('is detected in a realistic sample', () => {
    expect(findSecretShapes(text).map((s) => s.id)).toContain(id);
  });

  it('its hint (cheap prefilter) is a necessary condition of the sample', () => {
    const hint = SECRET_SHAPES.find((s) => s.id === id)!.hint;
    if (hint) expect(hint.test(text)).toBe(true);
  });

  it('is masked to prefix + suffix and the body disappears', () => {
    const out = redactText(text);
    expect(out).not.toContain(token);
    expect(out).not.toContain(token.slice(8, -5));
    expect(out).toContain('…');
    expect(out.startsWith('found ')).toBe(true);
    expect(out.endsWith(' in the log')).toBe(true);
  });

  it('is redacted identically when embedded in JSON text (structural path)', () => {
    const out = redactJsonText(JSON.stringify({ note: text }));
    expect(out).not.toContain(token.slice(8, -5));
  });

  it('is not matched by its near miss', () => {
    expect(findSecretShapes(miss).map((s) => s.id)).not.toContain(id);
    expect(redactText(miss)).toBe(miss);
  });

  it('is idempotent', () => {
    const once = redactText(text);
    expect(redactText(once)).toBe(once);
  });
});

describe('private-key shape', () => {
  const pem = '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAabcdef\nghijklmnop\n-----END RSA PRIVATE KEY-----';

  it('redacts a terminated block, keeping the markers only', () => {
    expect(redactText(`before\n${pem}\nafter`)).toBe(
      'before\n-----BEGIN RSA PRIVATE KEY-----\n…redacted…\n-----END RSA PRIVATE KEY-----\nafter',
    );
  });

  it('redacts an unterminated block to the end of the text and never shows the last body line', () => {
    const out = redactText('x\n-----BEGIN PRIVATE KEY-----\nMIIabc\nmorebody');
    expect(out).toBe('x\n-----BEGIN PRIVATE KEY-----\n…redacted…');
  });

  it('handles PGP armor', () => {
    const out = redactText('-----BEGIN PGP PRIVATE KEY BLOCK-----\nabc\n-----END PGP PRIVATE KEY BLOCK-----');
    expect(out).not.toContain('abc');
    expect(out).toContain('…redacted…');
  });

  it('does not touch a public certificate', () => {
    const cert = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----';
    expect(findSecretShapes(cert).map((s) => s.id)).not.toContain('private-key');
    expect(redactText(cert)).toBe(cert);
  });

  it('is idempotent', () => {
    const once = redactText(pem);
    expect(redactText(once)).toBe(once);
  });
});

describe('telegram-bot-url shape', () => {
  it('detects a Bot API URL and masks the token', () => {
    const url = `https://api.telegram.org/bot${tg}/getMe`;
    expect(findSecretShapes(url).map((s) => s.id)).toContain('telegram-bot-url');
    const out = redactText(url);
    expect(out).not.toContain('AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw');
    expect(out.startsWith('https://api.telegram.org/bot')).toBe(true);
    expect(out.endsWith('/getMe')).toBe(true);
  });

  it('ignores a too-short bot id', () => {
    expect(findSecretShapes('bot123:abcdefghijklmnopqrstuvwx').map((s) => s.id)).not.toContain('telegram-bot-url');
  });
});

describe('findSecretShapes', () => {
  it('is stateless across calls (global regex lastIndex is reset)', () => {
    const text = `a ${SHAPE_CASES[1]!.token}`;
    const first = findSecretShapes(text).map((s) => s.id);
    const second = findSecretShapes(text).map((s) => s.id);
    expect(second).toEqual(first);
    expect(first.length).toBeGreaterThan(0);
  });

  it('returns nothing for plain prose', () => {
    expect(findSecretShapes('The quick brown fox jumps over the lazy dog.')).toEqual([]);
  });
});

describe('maskToken / maskTail', () => {
  it('maskToken: *** below 18 chars, prefix 6 + ellipsis + suffix 4 from 18', () => {
    expect(maskToken('a'.repeat(17))).toBe('***');
    expect(maskToken('abcdefghijklmnopqr')).toBe('abcdef…opqr');
  });
  it('maskTail: only the last 4 show, **** when 4 or fewer', () => {
    expect(maskTail('')).toBe('****');
    expect(maskTail('abcd')).toBe('****');
    expect(maskTail('abcde')).toBe('****bcde');
    expect(maskTail('supersecretvalue1234')).toBe('****1234');
  });
});

describe('redactMatch', () => {
  it('returns the match unchanged when no group captured a token', () => {
    expect(redactMatch('abc', [undefined, ''], false)).toBe('abc');
  });
  it('masks the LAST non-empty group in place', () => {
    expect(redactMatch('k=value123', ['k', 'value123'], false)).toBe('k=***');
  });
  it('known tokens and display mode keep prefix+suffix when long enough', () => {
    const t = 'abcdefghijklmnopqrstu';
    expect(redactMatch(`x ${t}`, [t], true)).toBe('x abcdef…rstu');
    expect(redactMatch(`x ${t}`, [t], false, 'display')).toBe('x abcdef…rstu');
    expect(redactMatch(`x ${t}`, [t], false, 'strict')).toBe('x ***');
  });
  it('an explicit mask replaces the computed one', () => {
    expect(redactMatch('x tok', ['tok'], true, 'strict', '[R]')).toBe('x [R]');
  });
  it('never interprets $-patterns in the secret', () => {
    expect(redactMatch('x $&$1', ['$&$1'], false)).toBe('x ***');
  });
});

describe('redactText', () => {
  it('returns empty input untouched', () => {
    expect(redactText('')).toBe('');
  });

  it('redactSecrets is redactText with the defaults', () => {
    const s = 'GITHUB_TOKEN=abc123xyz';
    expect(redactSecrets(s)).toBe(redactText(s));
  });

  it('masks an ENV-style assignment', () => {
    expect(redactText('GITHUB_TOKEN=abc123xyz')).toBe('GITHUB_TOKEN=***');
  });

  it('masks a quoted ENV value that contains spaces', () => {
    expect(redactText('API_KEY="two words"')).toBe('API_KEY="***"');
  });

  it('leaves a benign ENV name (a count, an id) alone', () => {
    expect(redactText('TOKEN_COUNT=12345678')).toBe('TOKEN_COUNT=12345678');
    expect(redactText('PRIMARY_KEY=abcdefgh')).toBe('PRIMARY_KEY=abcdefgh');
  });

  it('does not treat MONKEY as a KEY assignment', () => {
    expect(redactText('MONKEY=banana12345')).toBe('MONKEY=banana12345');
  });

  it('masks a lower-case assignment with a secret-like value', () => {
    expect(redactText('password=hunter2hunter2')).toBe('password=***');
  });

  it('leaves a lower-case assignment with a short value alone', () => {
    expect(redactText('password=short')).toBe('password=short');
  });

  it('leaves a type word / call as value alone', () => {
    expect(redactText('token: string')).toBe('token: string');
    expect(redactText('const x = { token: getToken() }')).toBe('const x = { token: getToken() }');
  });

  it('masks a JSON field inside text', () => {
    expect(redactText('{"apiKey":"abcdefghij"}')).toBe('{"apiKey":"***"}');
  });

  it('masks a CLI flag value', () => {
    expect(redactText('run --token abc123def')).toBe('run --token ***');
  });

  it('masks an Authorization scheme credential but not prose', () => {
    expect(redactText('Authorization: Bearer abcdefgh12345678')).toBe('Authorization: Bearer ***');
    expect(redactText('Authorization: denied for user')).toBe('Authorization: denied for user');
  });

  it('masks a bare Bearer token', () => {
    expect(redactText('header Bearer abcdefghijklmnopqrstuv')).toBe('header Bearer ***');
  });

  it('masks a URL credential, with and without a user', () => {
    expect(redactText('postgres://user:p4ssw0rd@db.example.com/x')).toBe('postgres://user:***@db.example.com/x');
    expect(redactText('redis://:pw123@host')).toBe('redis://:***@host');
  });

  it('display mode keeps prefix+suffix of a long assignment value', () => {
    expect(redactText('password=hunter2hunter2hunter2', DEFAULT_SECRET_PATTERNS, 'display')).toBe('password=hunter…ter2');
  });

  it('a label callback tags the span instead of masking', () => {
    const t = SHAPE_CASES[1]!.token;
    expect(redactText(`found ${t}`, DEFAULT_SECRET_PATTERNS, 'strict', (id) => `[REDACTED:${id}]`)).toBe('found [REDACTED:github-token]');
  });

  it('custom patterns: a capture group is masked, a group-less pattern is left as is', () => {
    expect(redactText('a secret-123 b', [{ re: /(secret-\d+)/g }])).toBe('a *** b');
    expect(redactText('a secret-123 b', [{ re: /secret-\d+/g }])).toBe('a secret-123 b');
  });

  it('a $-pattern in the secret cannot corrupt the output', () => {
    expect(redactText('password=a$1b$$cdefg')).toBe('password=***');
  });

  it('leaves ordinary prose and package names alone', () => {
    const prose = 'Install sk-learn-components and read the token_count docs.';
    expect(redactText(prose)).toBe(prose);
  });

  it('regression: escaped JSON text keeps its backslashes (a lone backslash is never captured into a value)', () => {
    const escaped = 'API_TOKEN=\\"x1y2z3w4\\" run';
    const out = redactText(escaped);
    expect(out).not.toContain('x1y2z3w4');
    expect(out.endsWith(' run')).toBe(true);
  });

  it('is idempotent across a mixed corpus', () => {
    const corpus = [
      'GITHUB_TOKEN=abc123xyz',
      'password=hunter2hunter2',
      '{"apiKey":"abcdefghij"}',
      'run --token abc123def',
      'Authorization: Bearer abcdefgh12345678',
      'postgres://user:p4ssw0rd@db.example.com/x',
      `https://api.telegram.org/bot${tg}/getMe`,
      SHAPE_CASES.map((c) => c.text).join('\n'),
      '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
    ];
    for (const text of corpus) {
      const once = redactText(text);
      expect(redactText(once), text).toBe(once);
    }
  });
});

describe('redactJsonText', () => {
  it('redacts structurally and re-serialises when something changed', () => {
    expect(redactJsonText('{"password":"hunter2","ok":1}')).toBe('{"password":"[REDACTED]","ok":1}');
  });

  it('keeps the exact original text when nothing changed', () => {
    const text = '{ "a": 1,  "b": [1, 2] }';
    expect(redactJsonText(text)).toBe(text);
  });

  it('falls back to text mode for prose that starts with a brace and never throws', () => {
    expect(() => redactJsonText('{ not json password=hunter2hunter2')).not.toThrow();
    expect(redactJsonText('{ not json password=hunter2hunter2')).toBe('{ not json password=***');
  });

  it('plain text goes through text mode; empty stays empty', () => {
    expect(redactJsonText('')).toBe('');
    expect(redactJsonText('GITHUB_TOKEN=abc123xyz')).toBe('GITHUB_TOKEN=***');
  });

  it('uses text mode when a big integer would be corrupted by a parse round trip', () => {
    const out = redactJsonText('{"id":12345678901234567890,"password":"x"}');
    expect(out).toContain('12345678901234567890');
    expect(out).toContain('"password":"***"');
  });

  it('handles an array document', () => {
    expect(redactJsonText('[{"token":"abc"}]')).toBe('[{"token":"[REDACTED]"}]');
  });
});

describe('redactThenCap', () => {
  it('redacts before cutting', () => {
    expect(redactThenCap('password=hunter2hunter2', 12)).toBe('password=***');
  });
  it('a cap that would split a token cannot leave a recognisable fragment', () => {
    const t = SHAPE_CASES[1]!.token;
    const out = redactThenCap(`xx ${t}`, 100);
    expect(out).not.toContain(t.slice(8, -5));
  });
  it('caps long clean text', () => {
    expect(redactThenCap('abcdefghij', 4)).toBe('abcd');
  });
});

describe('secretPatternSources / compileSecretPattern', () => {
  it('lists every default pattern as /source/flags', () => {
    const sources = secretPatternSources();
    expect(sources).toHaveLength(DEFAULT_SECRET_PATTERNS.length);
    for (const s of sources) expect(s).toMatch(/^\/.+\/[a-z]*$/);
  });

  it('every default pattern survives the config round trip', () => {
    secretPatternSources().forEach((raw, i) => {
      const compiled = compileSecretPattern(raw);
      const original = DEFAULT_SECRET_PATTERNS[i]!.re;
      expect(compiled, raw).not.toBeNull();
      expect(compiled!.source).toBe(original.source);
      expect(compiled!.flags).toBe(original.flags);
    });
  });

  it('a bare string is case-insensitive and global', () => {
    const re = compileSecretPattern('foo')!;
    expect(re.flags).toBe('gi');
    expect(re.test('FOO')).toBe(true);
  });

  it('/re/flags keeps its flags and always adds g', () => {
    expect(compileSecretPattern('/foo/i')!.flags).toBe('gi');
    expect(compileSecretPattern('/foo/g')!.flags).toBe('g');
    expect(compileSecretPattern('/foo/')!.flags).toBe('g');
  });

  it('returns null for blank or invalid patterns', () => {
    expect(compileSecretPattern('')).toBeNull();
    expect(compileSecretPattern('   ')).toBeNull();
    expect(compileSecretPattern('/(/')).toBeNull();
    expect(compileSecretPattern('(')).toBeNull();
  });
});

describe('isBenignKey / isSecretKey', () => {
  it.each([
    'credentialId', 'secretCount', 'apiKeyName', 'cookieConsent', 'passwordPolicy', 'cookiesEnabled',
    'authorizationStatus', 'credentialsProvided', 'PRIMARY_KEY', 'SORT_KEY', 'KEY_ID', 'nextPageToken', 'page_token',
  ])('%s is benign and not a secret key', (key) => {
    expect(isBenignKey(key)).toBe(true);
    expect(isSecretKey(key)).toBe(false);
  });

  it.each(['password', 'apiKey', 'token', 'secret', 'DB_PASSWORD', 'monkey', 'signedTokenUrl'])('%s is not benign', (key) => {
    expect(isBenignKey(key)).toBe(false);
  });

  it.each([
    'password', 'DB_PASSWORD', 'SecretAccessKey', 'SessionToken', 'api_key', 'private_key', 'credentials',
    'refresh_token', 'client_secret', 'signedTokenUrl', 'tokenUri', 'Authorization', 'Cookie', 'passphrase',
  ])('%s is a secret key', (key) => {
    expect(isSecretKey(key)).toBe(true);
  });

  it.each(['secretary', 'secretly', 'username', 'maxTokens', 'tokenCount', 'name', ''])('%s is not a secret key', (key) => {
    expect(isSecretKey(key)).toBe(false);
  });
});

describe('redactDeep', () => {
  it('masks anything under a secret-named key, objects and numbers included', () => {
    const out = redactDeep({ password: 'x', user: 'bob', nested: { apiKey: { a: 1 } }, secret: 12345, n: 5 });
    expect(out).toEqual({ password: '[REDACTED]', user: 'bob', nested: { apiKey: '[REDACTED]' }, secret: '[REDACTED]', n: 5 });
  });

  it('leaves null / undefined / boolean under a secret key as they are', () => {
    const out = redactDeep({ token: null, password: undefined, secret: true });
    expect(out).toEqual({ token: null, password: undefined, secret: true });
  });

  it('redacts every string leaf, through objects and arrays', () => {
    const t = SHAPE_CASES[1]!.token;
    const out = redactDeep({ a: [`x ${t}`, { b: `y ${t}` }], c: 'password=hunter2hunter2' });
    const text = JSON.stringify(out);
    expect(text).not.toContain(t.slice(8, -5));
    expect(out.c).toBe('password=***');
  });

  it('keeps non-string leaves: numbers, booleans, null, undefined, Date', () => {
    const date = new Date(0);
    const out = redactDeep({ n: 1, b: false, z: null, u: undefined, d: date, nan: NaN });
    expect(out.n).toBe(1);
    expect(out.b).toBe(false);
    expect(out.z).toBeNull();
    expect(out.u).toBeUndefined();
    expect(out.d).toBe(date);
    expect(out.nan).toBeNaN();
  });

  it('stringifies bigint, function and symbol leaves', () => {
    const out = redactDeep({ big: 10n, sym: Symbol('s') }) as unknown as Record<string, unknown>;
    expect(out.big).toBe('10');
    expect(out.sym).toBe('Symbol(s)');
    const fn = (): number => 1;
    expect(redactDeep(fn)).toBe(String(fn));
  });

  it('returns primitives as they are', () => {
    expect(redactDeep(42)).toBe(42);
    expect(redactDeep(null)).toBeNull();
    expect(redactDeep(undefined)).toBeUndefined();
    expect(redactDeep('')).toBe('');
  });

  it('returns a fresh structure and never mutates the input', () => {
    const input = { password: 'x', list: [1, { token: 't' }] };
    const snapshot = JSON.stringify(input);
    const out = redactDeep(input);
    expect(out).not.toBe(input);
    expect(out.list).not.toBe(input.list);
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it('reports a true cycle as [CIRCULAR] and does not throw', () => {
    const a: Record<string, unknown> = { name: 'a' };
    a.self = a;
    const out = redactDeep(a) as Record<string, unknown>;
    expect(out.name).toBe('a');
    expect(out.self).toBe('[CIRCULAR]');
  });

  it('a node shared by two siblings (a DAG) is walked, not reported as a cycle', () => {
    const shared = { v: 'password=hunter2hunter2' };
    const out = redactDeep({ x: shared, y: shared }) as { x: { v: string }; y: { v: string } };
    expect(out.x.v).toBe('password=***');
    expect(out.y.v).toBe('password=***');
  });

  it('cuts at maxDepth with [MAX_DEPTH]', () => {
    expect(redactDeep({ a: { b: { c: 1 } } }, { maxDepth: 2 })).toEqual({ a: { b: '[MAX_DEPTH]' } });
  });

  it('applies maxEntries to arrays and objects', () => {
    expect(redactDeep([1, 2, 3, 4], { maxEntries: 2 })).toEqual([1, 2]);
    expect(redactDeep({ a: 1, b: 2, c: 3 }, { maxEntries: 2 })).toEqual({ a: 1, b: 2 });
  });

  it('applies maxString after redaction and marks the cut', () => {
    expect(redactDeep({ s: 'abcdefghij' }, { maxString: 4 })).toEqual({ s: 'abcd…[truncated]' });
    expect(redactDeep({ s: 'abcd' }, { maxString: 4 })).toEqual({ s: 'abcd' });
  });

  it('redacts a JSON-text string leaf structurally', () => {
    const out = redactDeep({ payload: '{"password":"hunter2","ok":1}' });
    expect(out.payload).toBe('{"password":"[REDACTED]","ok":1}');
  });

  it('redacts JSON nested inside a JSON string (bounded nesting), without hiding a quoted secret behind escaping', () => {
    const inner = JSON.stringify({ password: 'hunter2' });
    const out = redactDeep({ wrapper: JSON.stringify({ blob: inner }) });
    expect(JSON.stringify(out)).not.toContain('hunter2');
  });

  it('serialises to valid JSON after redaction', () => {
    const out = redactDeep({ a: 'GITHUB_TOKEN="abc 123 xyz"', b: ['x', { token: 'q' }] });
    expect(() => JSON.parse(JSON.stringify(out))).not.toThrow();
  });

  it('walks Errors: own props, message, stack, cause', () => {
    const t = SHAPE_CASES[1]!.token;
    const err = new Error(`boom ${t}`, { cause: new Error(`inner ${t}`) }) as Error & { token?: string; code?: string };
    err.token = 'abc';
    err.code = 'E_BAD';
    const out = redactDeep(err) as unknown as Record<string, unknown>;
    expect(out.name).toBe('Error');
    expect(out.token).toBe('[REDACTED]');
    expect(out.code).toBe('E_BAD');
    expect(typeof out.stack).toBe('string');
    expect(JSON.stringify(out)).not.toContain(t.slice(8, -5));
    expect((out.cause as Record<string, unknown>).name).toBe('Error');
  });

  it('walks AggregateError.errors, which is non-enumerable', () => {
    const t = SHAPE_CASES[1]!.token;
    const out = redactDeep(new AggregateError([new Error(`one ${t}`)], 'many')) as unknown as { errors: Array<{ message: string }> };
    expect(out.errors).toHaveLength(1);
    expect(out.errors[0]!.message).not.toContain(t.slice(8, -5));
  });

  it('walks Maps (secret string keys masked) and Sets (as arrays)', () => {
    const t = SHAPE_CASES[1]!.token;
    expect(redactDeep(new Map<string, unknown>([['password', 'x'], ['k', `v ${t}`]]))).toEqual([
      ['password', '[REDACTED]'],
      ['k', expect.not.stringContaining(t)],
    ]);
    expect(redactDeep(new Set(['a', 'password=hunter2hunter2']))).toEqual(['a', 'password=***']);
  });

  it('a JSON-Schema field definition under properties is not masked, but a plain value is', () => {
    expect(redactDeep({ properties: { password: { type: 'string' } } })).toEqual({ properties: { password: { type: 'string' } } });
    expect(redactDeep({ password: { type: 'string' } })).toEqual({ password: '[REDACTED]' });
    expect(redactDeep({ properties: { password: 'hunter2' } })).toEqual({ properties: { password: '[REDACTED]' } });
  });

  it('is idempotent on a nested structure', () => {
    const value = {
      password: 'x',
      list: ['GITHUB_TOKEN=abc123xyz', { token: 't', ok: 1 }],
      payload: '{"apiKey":"abcdefghij","n":1}',
      url: 'postgres://u:p4ss@h/db',
      jwt: SHAPE_CASES.find((c) => c.id === 'jwt')!.text,
    };
    const once = redactDeep(value);
    expect(redactDeep(once)).toEqual(once);
  });
});
