'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Surface } from '@/components/ui';
import { useApiPriceCard } from '@/lib/useApiPriceCard';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { useFormat } from '@/i18n/useFormat';
import type { ApiPriceCard } from '@/lib/apiPricingClient';

/**
 * The "API" tab of the pricing page: the pay-as-you-go price card for the Builderforce API.
 *
 * Every figure is read from the public price card (`GET /api/pricing/api`), the same data the
 * wallet debit charges from, so this page cannot drift from what a call costs. The catalog holds
 * sentences with placeholders; no number is typed here or in the catalogs.
 */
export function ApiPricingTab() {
  const t = useTranslations('apiPricing');
  const { card, error } = useApiPriceCard();

  if (error) return <p role="alert" style={{ color: 'var(--danger)' }}>{error || t('loadFailed')}</p>;
  if (!card) return <p style={{ color: 'var(--text-secondary)' }}>{t('loading')}</p>;
  return <ApiPriceCardView card={card} />;
}

export function ApiPriceCardView({ card }: { card: ApiPriceCard }) {
  const t = useTranslations('apiPricing');
  const fmt = useFormat();
  const { formatCents } = useMoneyFormat();
  const money = (cents: number) => formatCents(cents, { maximumFractionDigits: 3 });
  const pct = (value: number) => fmt.number(value / 100, { style: 'percent', maximumFractionDigits: 2 });
  const requestFee = money(card.requestFeeCents);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: '100%' }}>
      <p style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.55 }}>{t('intro')}</p>

      <div style={gridStyle}>
        <Section title={t('passThroughTitle')}>
          {t('passThroughBody', { feePct: pct(card.passThroughFeePct), requestFee })}
        </Section>
        <Section title={t('routerTitle')} accent>
          <p style={paragraph}>{t('routerBody', { sharePct: pct(card.savingsSharePct) })}</p>
          <p style={{ ...paragraph, fontWeight: 600, color: 'var(--text-primary)' }}>{t('routerCap')}</p>
        </Section>
        <Section title={t('byokTitle')}>
          <p style={paragraph}>{t('byokFree', { fee: money(card.byo.freeRequestFeeCents) })}</p>
          <p style={paragraph}>{t('byokPaid', { fee: money(card.byo.paidRequestFeeCents) })}</p>
        </Section>
        <Section title={t('freeTitle')}>
          {t('freeBody', { requestFee })}
        </Section>
      </div>

      <Surface padding="lg">
        <h3 style={headingStyle}>{t('volumeTitle')}</h3>
        <p style={paragraph}>{t('volumeIntro')}</p>
        <ul data-testid="api-volume-tiers" style={{ margin: '8px 0', paddingLeft: 18, color: 'var(--text-primary)', lineHeight: 1.7 }}>
          {card.volumeTiers.map((tier, index) => (
            <li key={tier.fromRequests}>
              {index === 0
                ? t('volumeBaseRow', { fee: money(tier.feeCents) })
                : t('volumeRow', { requests: tier.fromRequests, fee: money(tier.feeCents) })}
            </li>
          ))}
        </ul>
        <p style={paragraph}>
          {t('volumeFloor', { pct: pct(Math.min(...card.volumeTiers.map((tier) => tier.minPctOfVendorCost))) })}
        </p>
      </Surface>

      <Surface padding="lg">
        <h3 style={headingStyle}>{t('topUpTitle')}</h3>
        <p style={paragraph}>{t('topUpBody', { minimum: money(card.minimumTopUpCents) })}</p>
        <Link href="/billing" style={linkStyle}>{t('topUpCta')}</Link>
        {' '}
        <Link href="/docs/llm-api/quickstart" style={linkStyle}>{t('docsCta')}</Link>
      </Surface>
    </div>
  );
}

function Section({ title, accent, children }: { title: string; accent?: boolean; children: React.ReactNode }) {
  return (
    <Surface padding="lg" tone={accent ? 'accent' : 'panel'}>
      <h3 style={headingStyle}>{title}</h3>
      {typeof children === 'string' ? <p style={paragraph}>{children}</p> : children}
    </Surface>
  );
}

const gridStyle: React.CSSProperties = {
  display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
};
const headingStyle: React.CSSProperties = {
  margin: '0 0 8px', fontSize: 'var(--font-size-card-title)', fontWeight: 700, color: 'var(--text-primary)',
};
const paragraph: React.CSSProperties = {
  margin: '0 0 8px', color: 'var(--text-secondary)', lineHeight: 1.55, fontSize: 'var(--font-size-body)',
};
const linkStyle: React.CSSProperties = {
  color: 'var(--text-primary)', fontWeight: 600, fontSize: 'var(--font-size-small)', marginRight: 12,
};
