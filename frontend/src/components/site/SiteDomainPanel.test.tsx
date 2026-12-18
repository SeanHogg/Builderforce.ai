/**
 * HOST-G016 — "Use your own domain" is COMING SOON, and the ask is counted.
 *
 * The panel no longer claims, verifies or disconnects a domain (there is no Cloudflare for SaaS on
 * the $0 platform, so a claimed domain could only park at "issuing certificate"). Choosing it records
 * the person's interest server-side and shows the coming-soon state; someone who already asked sees
 * that state straight away. Every string it reads is translated in all five catalogs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/i18n/messages/en.json';
import de from '@/i18n/messages/de.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';

const api = vi.hoisted(() => ({ get: vi.fn(), registerInterest: vi.fn() }));
// The real RoleGate renders; only the caller's role is stubbed. DEVELOPER+ by default.
const perm = vi.hoisted(() => ({ allowed: true }));

vi.mock('@/lib/rbac', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rbac')>()),
  usePermission: () => ({ allowed: perm.allowed, role: perm.allowed ? 'developer' : 'viewer', required: 'developer' }),
}));
vi.mock('@/domains/guest/presentation/useSampleWorkspace', () => ({
  useSampleWorkspace: () => ({ ready: true, signedIn: true }),
}));

vi.mock('@/lib/growthApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/growthApi')>()),
  siteDomainApi: api,
}));

const { SiteDomainPanel } = await import('./SiteGrowthPanels');

const URL_LIVE = 'https://acme.builderforce.ai';
const notAsked = { status: 'coming_soon', interested: false, registeredAt: null, url: URL_LIVE };
const asked = { status: 'coming_soon', interested: true, registeredAt: '2026-12-18T10:00:00.000Z', url: URL_LIVE };

beforeEach(() => {
  api.get.mockReset();
  api.registerInterest.mockReset();
  perm.allowed = true;
});

describe('SiteDomainPanel — custom domains are coming soon', () => {
  it('regression: offers "Use your own domain" and no claim / verify / DNS controls', async () => {
    api.get.mockResolvedValue(notAsked);
    render(<SiteDomainPanel projectId={42} />);

    expect(await screen.findByRole('button', { name: 'site.domain.useOwnDomain' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    for (const retired of ['connect', 'verify', 'disconnect', 'txtRecord', 'cnameRecord']) {
      expect(screen.queryByText(`site.domain.${retired}`)).not.toBeInTheDocument();
    }
    expect(screen.queryByTestId('site-domain-coming-soon')).not.toBeInTheDocument();
  });

  it('regression: clicking records the interest and shows the coming-soon state with the live address', async () => {
    api.get.mockResolvedValue(notAsked);
    api.registerInterest.mockResolvedValue(asked);
    render(<SiteDomainPanel projectId={42} />);

    fireEvent.click(await screen.findByRole('button', { name: 'site.domain.useOwnDomain' }));

    await waitFor(() => expect(api.registerInterest).toHaveBeenCalledWith(42));
    expect(await screen.findByTestId('site-domain-coming-soon')).toBeInTheDocument();
    expect(screen.getByText('site.domain.comingSoonTitle')).toBeInTheDocument();
    expect(screen.getByText('site.domain.comingSoonBadge')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: URL_LIVE })).toHaveAttribute('href', URL_LIVE);
    expect(screen.queryByRole('button', { name: 'site.domain.useOwnDomain' })).not.toBeInTheDocument();
  });

  it('regression: someone who already asked sees coming soon directly and is not asked again', async () => {
    api.get.mockResolvedValue(asked);
    render(<SiteDomainPanel projectId={42} />);

    expect(await screen.findByTestId('site-domain-coming-soon')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'site.domain.useOwnDomain' })).not.toBeInTheDocument();
    expect(api.registerInterest).not.toHaveBeenCalled();
  });

  it('says so when recording the ask fails, and keeps the action', async () => {
    api.get.mockResolvedValue(notAsked);
    api.registerInterest.mockRejectedValue(new Error('offline'));
    render(<SiteDomainPanel projectId={42} />);

    fireEvent.click(await screen.findByRole('button', { name: 'site.domain.useOwnDomain' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'site.domain.useOwnDomain' })).toBeInTheDocument();
  });

  it('regression: a viewer sees the action DISABLED with the required role, and cannot register interest', async () => {
    perm.allowed = false;
    api.get.mockResolvedValue(notAsked);
    render(<SiteDomainPanel projectId={42} />);

    const action = await screen.findByRole('button', { name: 'site.domain.useOwnDomain' });
    // Disabled, never hidden: the button is still there, wrapped in the gate's role hint.
    const gate = action.closest('[aria-disabled]');
    expect(gate).not.toBeNull();
    expect(gate?.getAttribute('title')).toMatch(/common\.requiresRoleHint/);

    fireEvent.click(action);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.registerInterest).not.toHaveBeenCalled();
    expect(screen.queryByTestId('site-domain-coming-soon')).not.toBeInTheDocument();
  });

  it('a developer\'s action is not gated', async () => {
    api.get.mockResolvedValue(notAsked);
    render(<SiteDomainPanel projectId={42} />);
    const action = await screen.findByRole('button', { name: 'site.domain.useOwnDomain' });
    expect(action.closest('[aria-disabled]')).toBeNull();
  });

  it('renders nothing for a project with no published site', async () => {
    api.get.mockRejectedValue(new Error('404'));
    const { container } = render(<SiteDomainPanel projectId={42} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith(42));
    expect(container).toBeEmptyDOMElement();
  });
});

describe('regression: the domain panel is localized in all five catalogs', () => {
  const CATALOGS = { en, de, es, fr, zh } as unknown as Record<string, { site: { domain: Record<string, unknown> } }>;
  const source = readFileSync(join(__dirname, 'SiteGrowthPanels.tsx'), 'utf8');
  const panel = source.slice(source.indexOf('export function SiteDomainPanel'), source.indexOf('export function SiteTrafficPanel'));
  const keys = [...new Set([...panel.matchAll(/\bt\('([A-Za-z]+)'/g)].map((m) => m[1]!))];

  it('reads the coming-soon keys', () => {
    expect(keys).toEqual(expect.arrayContaining(['title', 'description', 'useOwnDomain', 'comingSoonBadge', 'comingSoonTitle', 'comingSoonBody', 'liveAt', 'genericError']));
  });

  it.each(Object.keys(CATALOGS))('%s carries every key the panel reads, and no retired claim/verify copy', (locale) => {
    const domain = CATALOGS[locale]!.site.domain;
    for (const key of keys) expect(typeof domain[key] === 'string' && (domain[key] as string).trim().length > 0, `${locale}: site.domain.${key}`).toBe(true);
    for (const retired of ['placeholder', 'inputLabel', 'connect', 'verify', 'disconnect', 'txtRecord', 'cnameRecord', 'cnameMissing', 'claimChanged', 'status']) {
      expect(domain, `${locale}: site.domain.${retired}`).not.toHaveProperty(retired);
    }
  });

  it.each(['de', 'es', 'fr', 'zh'])('%s is translated, not English copy', (locale) => {
    const domain = CATALOGS[locale]!.site.domain;
    const english = CATALOGS.en!.site.domain;
    for (const key of ['useOwnDomain', 'comingSoonTitle', 'comingSoonBody', 'liveAt']) {
      expect(domain[key], `${locale}: site.domain.${key}`).not.toBe(english[key]);
    }
  });
});
