import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMAIL_LOCALES } from './emailLocale';
import { renderEmailDocument } from './emailChrome';
import { composeEmail, EMAIL_TEMPLATES } from './emailTemplateRegistry';
import type { EmailTemplateId, EmailTemplateInputs } from './emailTemplateTypes';
import { sendMagicLinkEmail, sendReleaseDigestEmail, sendVerificationCodeEmail } from './EmailService';

afterEach(() => vi.unstubAllGlobals());

const SAMPLE_INPUTS: { [K in EmailTemplateId]: EmailTemplateInputs[K] } = {
  magicLink: { name: 'Ada', magicUrl: 'https://builderforce.ai/auth/magic?t=1', anonId: 'anon-1' },
  verificationCode: { name: 'Ada', code: '123456' },
  welcome: { name: 'Ada', appBaseUrl: 'https://builderforce.ai', accountType: 'standard' },
  accountTypeSelected: { name: 'Ada', appBaseUrl: 'https://builderforce.ai', accountType: 'freelancer' },
  adminPasswordReset: { magicUrl: 'https://builderforce.ai/auth/magic?t=2' },
  workspaceInvite: { workspaceName: 'Acme', inviterName: 'Grace', signupUrl: 'https://builderforce.ai/signup', role: 'developer' },
  chatInvite: { chatTitle: 'Plan', inviterName: 'Grace', chatUrl: 'https://builderforce.ai/chat/1' },
  creationSessionInvite: {
    sessionTitle: 'Canvas', inviterName: 'Grace', sessionUrl: 'https://builderforce.ai/create/1', role: 'editor', expiresAt: '2027-01-01',
  },
  llmHealthAlert: {
    changes: [{ vendor: 'openrouter', previousStatus: 'ok', currentStatus: 'down', okCount: 1, failedCount: 2, probedCount: 3, failedModels: ['m1'] }],
    timestampIso: '2026-12-06T00:00:00Z',
  },
  byoCredentialAlert: {
    rows: [{ provider: 'OpenAI', reason: 'capacity', status: 429, vendor: 'openai', detail: 'quota' }],
    timestampIso: '2026-12-06T00:00:00Z',
  },
  storageCapNotice: { threshold: 80, usedBytes: 40_000_000, capBytes: 50_000_000, appBaseUrl: 'https://builderforce.ai' },
  creditCapNotice: { threshold: 80, remainingCredits: 90, allowanceCredits: 450, appBaseUrl: 'https://builderforce.ai' },
  planChangeNotice: { plan: 'pro', effectiveDate: '2027-01-10T00:00:00.000Z', appBaseUrl: 'https://builderforce.ai' },
  apiBalanceStatement: {
    month: '2026-11', openingCents: 1000, topUpsCents: 2500, refundsCents: 0,
    debits: [{ reason: 'tokens', amountCents: 800 }, { reason: 'request_fee', amountCents: 120 }], closingCents: 2580, appBaseUrl: 'https://builderforce.ai',
  },
  apiAutoReloadDeclined: { reloadCents: 2500, appBaseUrl: 'https://builderforce.ai' },
  report: { subject: 'Weekly status', report: { reportType: 'project_status', summary: { deployments: 4 } } },
  releaseDigest: {
    name: 'Ada',
    items: [{ version: '1.2.3', title: 'Faster builds', body: 'Much faster.', category: 'new' }],
    appBaseUrl: 'https://builderforce.ai',
    unsubscribeUrl: 'https://builderforce.ai/unsubscribe?t=1',
  },
};

const IDS = Object.keys(EMAIL_TEMPLATES) as EmailTemplateId[];

describe('email template registry', () => {
  it('has a sample input for every registered template, so none goes untested', () => {
    expect(IDS.sort()).toEqual((Object.keys(SAMPLE_INPUTS) as EmailTemplateId[]).sort());
  });

  it.each(IDS)('%s composes a subject and body in every locale', (id) => {
    for (const locale of EMAIL_LOCALES) {
      const composed = composeEmail(id, locale, 'user@example.com', SAMPLE_INPUTS[id] as never);
      expect(composed.subject.trim().length).toBeGreaterThan(0);
      expect(composed.body.length).toBeGreaterThan(0);
      expect(composed.subject).not.toContain('{{');
      expect(composed.subject).not.toContain('undefined');
    }
  });

  it('renders a whole document with every placeholder substituted', () => {
    for (const id of IDS) {
      const { copy, ...composed } = composeEmail(id, 'en', 'user@example.com', SAMPLE_INPUTS[id] as never);
      const html = renderEmailDocument({ ...composed, copy, locale: 'en' });
      expect(html).toContain('<html lang="en">');
      expect(html).not.toMatch(/\{\{(Subject|Lang|Year|RecipientName|AppUrl|MagicUrl)\}\}/);
    }
  });

  it('only the lifecycle digest carries an unsubscribe URL, and only the code mail requires a provider', () => {
    const withUnsubscribe = IDS.filter(
      (id) => composeEmail(id, 'en', 'u@example.com', SAMPLE_INPUTS[id] as never).unsubscribeUrl !== undefined,
    );
    const requiring = IDS.filter(
      (id) => composeEmail(id, 'en', 'u@example.com', SAMPLE_INPUTS[id] as never).requireProvider === true,
    );
    expect(withUnsubscribe).toEqual(['releaseDigest']);
    expect(requiring).toEqual(['verificationCode']);
  });

  it('keeps the vendor-health subject machine-shaped in every locale', () => {
    const subjects = new Set(EMAIL_LOCALES.map(
      (locale) => composeEmail('llmHealthAlert', locale, 'u@example.com', SAMPLE_INPUTS.llmHealthAlert).subject,
    ));
    expect([...subjects]).toEqual(['[Builderforce] LLM vendor health changed — openrouter=down']);
  });

  it('attaches the anon id to the magic link', () => {
    const { vars } = composeEmail('magicLink', 'en', 'u@example.com', SAMPLE_INPUTS.magicLink);
    expect(vars?.MagicUrl).toBe('https://builderforce.ai/auth/magic?t=1&aid=anon-1');
  });

  it('escapes recipient-supplied values in the invite subject', () => {
    const { subject } = composeEmail('workspaceInvite', 'en', 'u@example.com', {
      ...SAMPLE_INPUTS.workspaceInvite, inviterName: '<b>Grace</b>',
    });
    expect(subject).not.toContain('<b>');
  });
});

describe('regression: the public senders deliver what the registry composes', () => {
  const stubFetch = () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    return fetchMock;
  };
  const sentHtml = (fetchMock: ReturnType<typeof stubFetch>) =>
    (JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string) as { html: string; subject: string });

  it('sendVerificationCodeEmail sends the composed code mail', async () => {
    const fetchMock = stubFetch();
    await sendVerificationCodeEmail({ RESEND_API_KEY: 're_test' }, 'u@example.com', 'Ada', '654321');
    const sent = sentHtml(fetchMock);
    expect(sent.subject).toContain('654321');
    expect(sent.html).toContain('654321');
  });

  it('sendMagicLinkEmail threads the anon id into the link', async () => {
    const fetchMock = stubFetch();
    await sendMagicLinkEmail({ RESEND_API_KEY: 're_test' }, 'u@example.com', 'Ada', 'https://builderforce.ai/m?t=1', 'anon-9');
    expect(sentHtml(fetchMock).html).toContain('aid=anon-9');
  });

  it('sendReleaseDigestEmail renders the opt-out the lifecycle template is obliged to carry', async () => {
    const fetchMock = stubFetch();
    await sendReleaseDigestEmail(
      { RESEND_API_KEY: 're_test' }, 'u@example.com', 'Ada', SAMPLE_INPUTS.releaseDigest.items,
      'https://builderforce.ai', 'https://builderforce.ai/unsubscribe?t=1',
    );
    expect(sentHtml(fetchMock).html).toContain('https://builderforce.ai/unsubscribe?t=1');
  });
});
