import { describe, it, expect, vi, afterEach } from 'vitest';
import { sendDailyBriefEmail, BRIEF_EMAIL_ITEM_LIMIT, type DailyBriefEmailIssue } from './dailyBriefEmail';
import { EMAIL_LOCALES } from './emailLocale';

function stubFetch() {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function sentBody(fn: ReturnType<typeof stubFetch>) {
  return JSON.parse(fn.mock.calls[0]![1]!.body as string) as { to: string[]; subject: string; html: string };
}

afterEach(() => vi.unstubAllGlobals());

const issue = (itemCount = 7): DailyBriefEmailIssue => ({
  date: '2026-12-04',
  headline: 'Small models get serious',
  summary: 'A busy day for local inference.',
  items: Array.from({ length: itemCount }, (_, i) => ({
    title: `Item ${i + 1} <b>`,
    url: i === 0 ? 'javascript:alert(1)' : `https://example.test/${i}`,
    category: 'local-inference' as const,
    evidence: i % 2 === 0 ? ('verified' as const) : ('claim' as const),
    summary: `Summary ${i + 1}`,
  })),
  recommendations: [
    { title: 'Try A', rationale: 'Because A' },
    { title: 'Try B', rationale: 'Because B' },
    { title: 'Try C', rationale: 'Because C' },
  ],
});

const send = (locale: (typeof EMAIL_LOCALES)[number] = 'en', value = issue()) =>
  sendDailyBriefEmail({ RESEND_API_KEY: 'k' }, 'a@example.test', 'Ada', value, 'https://app.test', 'https://api.test/u?token=t', locale);

describe('sendDailyBriefEmail', () => {
  it('uses the subject "Daily AI Brief — {headline}" and links to the dated issue', async () => {
    const fetchMock = stubFetch();
    await send();
    const body = sentBody(fetchMock);
    expect(body.subject).toBe('Daily AI Brief — Small models get serious');
    expect(body.html).toContain('https://app.test/blog/brief/2026-12-04');
  });

  it('carries only the top five items and all three recommendations', async () => {
    const fetchMock = stubFetch();
    await send();
    const { html } = sentBody(fetchMock);
    expect(BRIEF_EMAIL_ITEM_LIMIT).toBe(5);
    expect(html).toContain('Summary 5');
    expect(html).not.toContain('Summary 6');
    for (const title of ['Try A', 'Try B', 'Try C']) expect(html).toContain(title);
  });

  it('escapes feed-supplied text and never links a non-http url', async () => {
    const fetchMock = stubFetch();
    await send();
    const { html } = sentBody(fetchMock);
    expect(html).toContain('Item 1 &lt;b&gt;');
    expect(html).not.toContain('javascript:');
  });

  it('labels evidence in words and renders the opt-out footer and the unsubscribe link', async () => {
    const fetchMock = stubFetch();
    await send();
    const { html } = sentBody(fetchMock);
    expect(html).toContain('Verified');
    expect(html).toContain('Claim');
    expect(html).toContain('This is the Daily AI Brief');
    expect(html).toContain('https://app.test/settings');
    expect(html).toContain('https://api.test/u?token=t');
  });

  it('has localized chrome for every email locale', async () => {
    for (const locale of EMAIL_LOCALES) {
      const fetchMock = stubFetch();
      await send(locale);
      const { html } = sentBody(fetchMock);
      expect(html).toContain(`lang="${locale}"`);
      expect(html).toContain('https://app.test/settings');
      vi.unstubAllGlobals();
    }
  });

  it('is a no-op when email delivery is unconfigured', async () => {
    const fetchMock = stubFetch();
    await sendDailyBriefEmail({}, 'a@example.test', 'Ada', issue(), 'https://app.test', 'https://api.test/u', 'en');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
