import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendSpawnParentEmail } from './spawnParentEmail';
import { EMAIL_LOCALES } from './emailLocale';

function stubFetch() {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

const sentHtml = (fn: ReturnType<typeof stubFetch>) =>
  (JSON.parse(fn.mock.calls[0]![1]!.body as string) as { html: string }).html;

afterEach(() => vi.unstubAllGlobals());

const VARS = {
  player: 'Sam', endDate: 'Dec 12', daysLeft: 3, trialDays: 7, credits: '150', builds: '18', price: '$1.99', parentUrl: 'https://app.test/p',
};

const send = (locale: (typeof EMAIL_LOCALES)[number]) =>
  sendSpawnParentEmail({ RESEND_API_KEY: 'k' }, 'parent@example.test', 'start', VARS, 'https://api.test/u', locale);

describe('Spawn parent email wording', () => {
  it.each(EMAIL_LOCALES)('regression: %s says credits, never tokens, and quotes no pack price', async (locale) => {
    const fetchMock = stubFetch();
    await send(locale);
    const html = sentHtml(fetchMock);
    expect(html).toContain('150');
    expect(html).not.toMatch(/\{\{Credits\}\}|\{\{Tokens\}\}/);
    expect(html).not.toMatch(/\b[Tt]okens?\b|代币/);
    // The membership price is passed in; no pack price is typed into the copy.
    expect(html).not.toContain('$10');
    expect(html).not.toContain('10 $');
    expect(html).not.toContain('10 美元');
  });
});
