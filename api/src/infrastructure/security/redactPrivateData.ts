/**
 * redactPrivateData — THE tenant-private-data redactor: e-mail addresses, phone numbers, URLs,
 * IP addresses (v4, and v6 full or compressed), bare internal hostnames, and the caller's own
 * private terms (a reporter, a help-desk reference). Each becomes a placeholder (`<email>`,
 * `<phone>`, `<url>`, `<ip>`, `<host>`, `<private>`).
 *
 * The sibling of {@link redactSecrets} (credentials). Text that leaves a tenant's own record for
 * a shared or durable store — a learning a reviewer approves, a verified-outcome fact — goes
 * through {@link redactSecretsAndPrivateData}: credentials first, then private data.
 *
 * The primitives are exported for callers that need only part of it with their own
 * placeholders (`maskEmails`, `maskDigitRuns` — the campaign sender's failure normaliser).
 *
 * Deterministic and pure: regular expressions only, no lookups.
 */
import { redactSecrets } from './redactSecrets';

type PrivateTerms = ReadonlyArray<string | null | undefined>;

const EMAIL = /[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g;
/** 7 or more digits with an optional `+` and separators — any phone-number-like run. */
const DIGIT_RUN = /\+?\d[\d\s().-]{5,}\d/g;
const URL_RE = /\b(?:https?|ftp|wss?):\/\/[^\s<>"')]+/gi;
const IPV4 = /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/g;
const IPV6_GROUPS = '[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6}';
/** Full / long form, then compressed (`fe80::1`, `2001:db8::5`, `::1`). A lone `::` is not an address. */
const IPV6 = new RegExp(
  [
    '\\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\\b',
    `(?<![\\w:])${IPV6_GROUPS}::(?:${IPV6_GROUPS})?(?![\\w:])`,
    `(?<![\\w:])::${IPV6_GROUPS}(?![\\w:])`,
  ].join('|'),
  'gi',
);
/** A separated North-American number, or an unseparated E.164 one (`+14155550134`). */
const PHONE = /(?:\+\d{1,3}[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|(?<![\w+])\+[1-9]\d{7,14}\b/g;
/**
 * The last label of a host this redactor recognises: public suffixes a tenant's own hosts sit
 * under, and the internal ones (`.internal`, `.local`, `.corp`, …). A closed list on purpose —
 * a file name (`package.json`, `app.config.ts`) or a member path (`this.pool.max`) is not a host.
 */
const HOST_SUFFIXES = [
  'com', 'net', 'org', 'io', 'dev', 'ai', 'co', 'cloud', 'edu', 'gov', 'biz', 'info',
  'us', 'uk', 'eu', 'de', 'fr', 'nl', 'ca', 'au', 'in', 'jp',
  'internal', 'local', 'localdomain', 'lan', 'corp', 'intranet', 'home', 'example', 'test', 'invalid',
];
/**
 * A bare FQDN with no scheme (`db-prod-3.acme.internal`): every label starts with a LETTER, so a
 * version (`3.2`, `v1.2.3` has no such suffix) or an address is never a host.
 */
const HOSTNAME = new RegExp(`(?<![\\w.@/-])(?:[a-z][a-z0-9-]{0,62}\\.)+(?:${HOST_SUFFIXES.join('|')})(?![\\w-]|\\.[a-z0-9])`, 'gi');
/** Private terms shorter than this are not scrubbed: a two-letter term would shred ordinary words. */
const MIN_PRIVATE_TERM = 3;

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every e-mail address → `placeholder`. */
export function maskEmails(text: string, placeholder = '<email>'): string {
  return text.replace(EMAIL, placeholder);
}

/** Every phone-number-like digit run (7+ digits, optional `+` and separators) → `placeholder`. Short numbers stay. */
export function maskDigitRuns(text: string, placeholder: string): string {
  return text.replace(DIGIT_RUN, placeholder);
}

/** The caller's private terms, verbatim and case-insensitively, longest first (a term containing another goes whole). */
function maskPrivateTerms(text: string, privateTerms: PrivateTerms): string {
  const terms = privateTerms
    .map((t) => (t ?? '').trim())
    .filter((t) => t.length >= MIN_PRIVATE_TERM)
    .sort((a, b) => b.length - a.length);
  let out = text;
  for (const term of terms) out = out.replace(new RegExp(escapeRe(term), 'gi'), '<private>');
  return out;
}

/** Tenant-private data → placeholders. Credentials are NOT handled here: see {@link redactSecretsAndPrivateData}. */
export function redactPrivateData(text: string, privateTerms: PrivateTerms = []): string {
  return maskEmails(maskPrivateTerms(text, privateTerms).replace(URL_RE, '<url>'))
    .replace(IPV6, '<ip>')
    .replace(IPV4, '<ip>')
    .replace(HOSTNAME, '<host>')
    .replace(PHONE, '<phone>');
}

/** Credentials first (the ONE secret redactor), then tenant-private data. */
export function redactSecretsAndPrivateData(text: string, privateTerms: PrivateTerms = []): string {
  return redactPrivateData(redactSecrets(text), privateTerms);
}
