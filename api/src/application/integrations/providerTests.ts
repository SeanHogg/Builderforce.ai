/**
 * Connectivity tests for every connectable provider — ONE registry.
 *
 * These used to be 17 functions and a 17-case `switch` inside
 * `presentation/routes/integrationRoutes.ts`. Adding the Data + Marketing
 * families would have made that switch 41 cases long in a route handler, so the
 * dispatch is now a lookup table and the HTTP clients live in the application
 * layer where they belong.
 *
 * Two sources feed the table:
 *   • the SCM/PM/ITSM providers below, each with its own hand-written probe;
 *   • the Data + Marketing catalog (`dataProviderCatalog.ts`), whose probe is
 *     derived from the same `buildRequest` the workflow node executes — so for
 *     those providers a passing test and a working node are the same code path
 *     by construction, not by review.
 *
 * Every probe returns `{ ok, message }` and never throws: a failed test is a
 * normal answer, and the message is shown to the user verbatim.
 */

import { githubStatusMessage } from './githubTestError';
import { exaSearchVendor, linkupSearchVendor, ollamaSearchVendor, tavilySearchVendor, type WebSearchVendor } from '../runtime/webSearchVendors';
import { testGmail, testGoogleDrive } from './googleOAuth';
import {
  providerSpec,
  testCatalogProvider,
  validateCredentials,
} from './dataProviderCatalog';
import { connectableCatalog, type LegacyProviderId } from './connectableCatalog';

export interface TestResult {
  ok: boolean;
  message: string;
}

/** A probe: takes the decrypted blob and the credential's optional base URL. */
export type ProviderTest = (
  creds: Record<string, unknown>,
  baseUrl: string | null,
) => Promise<TestResult>;

// ---------------------------------------------------------------------------
// SCM / PM / ITSM probes
// ---------------------------------------------------------------------------

function probeResult(provider: string, res: Response): TestResult {
  return res.ok ? { ok: true, message: 'Connected' } : { ok: false, message: `${provider} API returned ${res.status}` };
}

function basicProbe(provider: string, path: string, userKey: string, passwordKey?: string) {
  return async (creds: Record<string, unknown>, baseUrl: string | null): Promise<TestResult> => {
    const user = creds[userKey];
    const password = passwordKey ? creds[passwordKey] : 'X';
    if (!user || !password || !baseUrl) {
      const fields = passwordKey ? `${userKey}, ${passwordKey},` : userKey;
      return { ok: false, message: `${fields} and baseUrl are required` };
    }
    return probeResult(provider, await fetch(baseUrl.replace(/\/$/, '') + path, {
      headers: { Authorization: `Basic ${btoa(`${user}:${password}`)}`, Accept: 'application/json' },
    }));
  };
}

function tokenProbe(provider: string, url: string, key: string, prefix: string, accept?: string) {
  return async (creds: Record<string, unknown>): Promise<TestResult> => {
    if (!creds[key]) return { ok: false, message: `${key} is required` };
    return probeResult(provider, await fetch(url, {
      headers: { Authorization: prefix + creds[key], ...(accept ? { Accept: accept } : {}) },
    }));
  };
}

function graphProbe(provider: string, url: string, key: string, field: string, headers = {}) {
  return async (creds: Record<string, unknown>): Promise<TestResult> => {
    const token = creds[key] as string;
    if (!token) return { ok: false, message: `${key} is required` };
    const res = await fetch(url, {
      method: 'POST', headers: { Authorization: token, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ query: `{ ${field} { id } }` }),
    });
    if (!res.ok) return probeResult(provider, res);
    const json = await res.json() as { errors?: unknown[] };
    const label = key === 'apiKey' ? 'API key' : 'token';
    return json.errors?.length ? { ok: false, message: `${provider} rejected the ${label}` } : probeResult(provider, res);
  };
}

async function testGitHub(creds: Record<string, unknown>): Promise<TestResult> {
  const token = creds.accessToken as string;
  if (!token) return { ok: false, message: 'accessToken is required' };
  try {
    const res = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'Builderforce/1.0', Accept: 'application/vnd.github+json' },
    });
    return res.ok
      ? { ok: true, message: 'Connected' }
      : { ok: false, message: githubStatusMessage(res.status, 'token') };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Network error contacting GitHub' };
  }
}

/** Connectivity test for a BYO web-search key: run one real query through the SAME
 *  vendor adapter the agent uses, so "Test" proves exactly what `web_search` will do
 *  (right key, right endpoint, right parse) rather than a look-alike request.
 *
 *  One factory for every keyed search vendor — the adapters already differ where they
 *  need to, and a per-vendor copy of this would only differ in the noun. */
function testWebSearchVendor(vendor: WebSearchVendor) {
  return async (creds: Record<string, unknown>): Promise<TestResult> => {
    const raw = creds.apiKey ?? creds.apiToken ?? creds.token;
    const key = typeof raw === 'string' ? raw.trim() : '';
    if (!key) return { ok: false, message: 'apiKey is required' };
    const r = await vendor.search('builderforce connectivity check', { apiKey: key });
    return r.ok
      ? { ok: true, message: `Connected — ${r.results?.length ?? 0} result(s). Research now searches ${vendor.label}'s full web index instead of the keyless encyclopedic one.` }
      : { ok: false, message: r.error ?? 'Search request failed' };
  };
}

async function testGitLab(creds: Record<string, unknown>, baseUrl: string | null): Promise<TestResult> {
  const token = creds.accessToken as string;
  if (!token) return { ok: false, message: 'accessToken is required' };
  // Self-hosted GitLab supported via baseUrl; default to gitlab.com.
  const root = baseUrl?.replace(/\/$/, '') || 'https://gitlab.com';
  const res = await fetch(`${root}/api/v4/user`, {
    headers: { Authorization: `Bearer ${token}`, 'PRIVATE-TOKEN': token },
  });
  return res.ok ? { ok: true, message: 'Connected' } : { ok: false, message: `GitLab API returned ${res.status}` };
}

async function testSentry(creds: Record<string, unknown>, baseUrl: string | null): Promise<TestResult> {
  const token = creds.token as string;
  if (!token) return { ok: false, message: 'token is required' };
  const root = baseUrl?.replace(/\/$/, '') || 'https://sentry.io';
  const res = await fetch(`${root}/api/0/organizations/`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  return res.ok ? { ok: true, message: 'Connected' } : { ok: false, message: `Sentry API returned ${res.status}` };
}

async function testClickUp(creds: Record<string, unknown>): Promise<TestResult> {
  const token = creds.token as string;
  if (!token) return { ok: false, message: 'token is required' };
  const res = await fetch('https://api.clickup.com/api/v2/user', {
    headers: { Authorization: token, Accept: 'application/json' },
  });
  return res.ok ? { ok: true, message: 'Connected' } : { ok: false, message: `ClickUp API returned ${res.status}` };
}

// ---------------------------------------------------------------------------
// The registry
// ---------------------------------------------------------------------------

/**
 * Hand-written probes, keyed by provider id. Typed by the legacy CONNECT FORMS
 * (connectableCatalog.ts), so a probe without a form — or a form without a
 * probe — is a compile error rather than a provider the gallery cannot render.
 */
const LEGACY_TESTS: Record<LegacyProviderId, ProviderTest> = {
  github: testGitHub,
  gitlab: testGitLab,
  jira: basicProbe('Jira', '/rest/api/3/myself', 'email', 'apiToken'),
  bitbucket: tokenProbe('Bitbucket', 'https://api.bitbucket.org/2.0/user', 'accessToken', 'Bearer '),
  confluence: basicProbe('Confluence', '/wiki/rest/api/space?limit=1', 'email', 'apiToken'),
  freshservice: basicProbe('Freshservice', '/api/v2/agents/me', 'apiKey'),
  freshdesk: basicProbe('Freshdesk', '/api/v2/agents?per_page=1', 'apiKey'),
  linear: graphProbe('Linear', 'https://api.linear.app/graphql', 'apiKey', 'viewer'),
  sentry: testSentry,
  pagerduty: tokenProbe('PagerDuty', 'https://api.pagerduty.com/users?limit=1', 'apiToken',  'Token token=', 'application/vnd.pagerduty+json;version=2'),
  servicenow: basicProbe('ServiceNow', '/api/now/table/sys_user?sysparm_limit=1', 'username', 'password'),
  monday: graphProbe('monday', 'https://api.monday.com/v2', 'token', 'me', { 'API-Version': '2024-01' }),
  asana: tokenProbe('Asana', 'https://app.asana.com/api/1.0/users/me', 'accessToken', 'Bearer ', 'application/json'),
  clickup: testClickUp,
  tavily: testWebSearchVendor(tavilySearchVendor),
  ollama: testWebSearchVendor(ollamaSearchVendor),
  exa: testWebSearchVendor(exaSearchVendor),
  linkup: testWebSearchVendor(linkupSearchVendor),
  gmail: (creds) => testGmail(creds),
  google_drive: (creds) => testGoogleDrive(creds),
};

/**
 * Every provider a credential can be stored for. Derived from the ONE connect
 * catalog — the same list the connect UI renders — so adding a provider there
 * cannot leave this endpoint rejecting it, nor the reverse.
 *
 * `google_calendar`, `rally` and `freshworks` are deliberately absent: they are
 * managed by their own OAuth/board-sync flows, not this CRUD.
 */
export const CONNECTABLE_PROVIDERS: readonly string[] = connectableCatalog().map((entry) => entry.id);

const CONNECTABLE_SET = new Set(CONNECTABLE_PROVIDERS);

export function isConnectableProvider(provider: unknown): provider is string {
  return typeof provider === 'string' && CONNECTABLE_SET.has(provider);
}

/**
 * Run the connectivity probe for a provider.
 *
 * Catalog providers route through `testCatalogProvider`, which issues the same
 * request their workflow node will; legacy providers use their bespoke probe.
 */
export async function testProviderCredential(
  provider: string,
  creds: Record<string, unknown>,
  baseUrl: string | null,
): Promise<TestResult> {
  const legacy = (LEGACY_TESTS as Record<string, ProviderTest | undefined>)[provider];
  if (legacy) return legacy(creds, baseUrl);
  if (providerSpec(provider)) return testCatalogProvider(provider, creds);
  return { ok: false, message: `Connectivity test not available for provider: ${provider}` };
}

/**
 * Validate a credential blob before it is encrypted and stored.
 *
 * Only catalog providers are checked here. Legacy providers now DESCRIBE their
 * fields too (connectableCatalog.ts, for the form), but their stored blobs
 * predate that description, so they keep today's behaviour: the probe is the
 * validation.
 */
export function validateProviderCredentials(
  provider: string,
  creds: Record<string, unknown>,
): { ok: true } | { ok: false; error: string } {
  const spec = providerSpec(provider);
  if (!spec) return { ok: true };
  return validateCredentials(spec, creds);
}
