'use client';

/**
 * `/billing` — the workspace's own billing console.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────────────
 * Settings' "Billing" tab pointed at `/pricing`, and `/pricing` is a MARKETING
 * page: it compares plans to somebody deciding whether to buy. A signed-in
 * customer clicking "Billing" is not deciding whether to buy — they are asking
 * "what am I on, what card is it charging, where is my money going, and what has
 * been paid out". Those are different questions and the plan-comparison grid
 * answers none of them, so they get their own destination. `/pricing` keeps the
 * comparison and this links to it, which is the correct direction: a console
 * links out to the brochure, not the other way round.
 *
 * Two sub-views, each its OWN ROUTE (`/billing`, `/billing/payouts`) rather than
 * a `?sub=` param, because both are things a person is sent a link to — "add your
 * bank details" is an email somebody receives — and a query param is a worse URL
 * to paste. Rendered through the one `DestinationIndex`, so the tabs sit across
 * the top exactly like every other nested sub-menu:
 *   - Account (`/billing`)           — plan, cycle, seats, billing email, card.
 *   - Payouts (`/billing/payouts`)   — where money goes OUT, and what has gone.
 *   - Get paid (`/billing/get-paid`) — where money comes IN, from the tenant's own
 *     customers. Its own view rather than a section under Payouts because the two
 *     are opposite directions with opposite counterparties: a payout destination is
 *     where WE send money, a merchant account is where a CUSTOMER sends it. Filing
 *     the second under the first is how a founder comes to look for "how do I
 *     invoice somebody" under a heading about their own bank details.
 *   - Tax (`/billing/tax`)           — a payee's own W-9/W-8, and (manager+) the
 *     year-end 1099 report. Its own tab rather than a Payouts section because the
 *     audiences differ: every payee fills the form, only a manager reads the
 *     report — folding it under Payouts would put a manager-only aggregate one
 *     click from a page every payee already has a reason to open.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePlanName } from '@/lib/usePlanName';
import PageContainer from '@/components/PageContainer';
import { DestinationIndex, type IndexItem } from '@/components/shell/DestinationIndex';
import { Button } from '@/components/ui';
import { RoleGate } from '@/components/RoleGate';
import { PayoutConnections } from '@/components/payouts/PayoutConnections';
import { MerchantAccount } from '@/components/billing/MerchantAccount';
import { CollectionsWorklist } from '@/components/billing/CollectionsWorklist';
import { openReceivables, type OpenReceivable } from '@/lib/founderOpsApi';
import { getStoredTenant } from '@/lib/auth';
import { billingApi, type BillingSubscription } from '@/lib/billingApi';
import { ManagedAgentHostPanel } from '@/components/workforce/ManagedAgentHostPanel';
import { cardValidationApi, type CardValidationState } from '@/lib/builderforceApi';
import { payoutsApi, type PayoutRecord } from '@/lib/payoutsApi';
import { TaxCenter } from '@/components/tax/TaxCenter';
import { useLocale } from 'next-intl';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { useFormat } from "@/i18n/useFormat";
import { faultText } from '@/lib/apiClient';
import { PrepaidReturnNotice } from '@/components/billing/PrepaidReturnNotice';
import { ApiBalanceCard } from '@/components/billing/ApiBalanceCard';
const cardStyle: React.CSSProperties = {
  background: 'var(--bg-base)',
  border: '1px solid var(--border-subtle)',
  borderRadius: 'var(--radius-lg)',
  padding: 20,
  marginBottom: 20,
};

const sectionTitle: React.CSSProperties = {
  fontSize: 'var(--font-size-card-title)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 14,
};

const rowStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--font-size-body)', padding: '6px 0',
};

const mutedText: React.CSSProperties = { fontSize: 'var(--font-size-body)', color: 'var(--text-muted)', margin: 0 };
const cellStyle: React.CSSProperties = { padding: '8px 10px 8px 0' };
const NOWRAP: React.CSSProperties = { whiteSpace: 'nowrap' };

/** One billing card: a title, an optional intro line, then its content. */
function Section({ title, intro, introGap = 14, children }: { title: string; intro?: string; introGap?: number; children: React.ReactNode }) {
  return (
    <div style={cardStyle}>
      <div style={sectionTitle}>{title}</div>
      {intro && <p style={{ ...mutedText, margin: `0 0 ${introGap}px`, lineHeight: 1.55 }}>{intro}</p>}
      {children}
    </div>
  );
}

/** A label/value line. */
function Line({ label, value, valueStyle }: { label: React.ReactNode; value: React.ReactNode; valueStyle?: React.CSSProperties }) {
  return (
    <div style={rowStyle}>
      <span style={{ color: 'var(--text-muted)' }}>{label}</span>
      <span style={{ color: 'var(--text-primary)', ...valueStyle }}>{value}</span>
    </div>
  );
}

interface TableCell { content: React.ReactNode; style?: React.CSSProperties }

/** A table that scrolls inside its own container; the page never does. */
function DataTable({ headings, minWidth, rows }: { headings: string[]; minWidth: number; rows: Array<{ key: string | number; cells: TableCell[] }> }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-body)', minWidth }}>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} style={{ textAlign: 'left', padding: '6px 10px 6px 0', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, cells }) => (
            <tr key={key} style={{ borderTop: '1px solid var(--border-subtle)' }}>
              {cells.map((cell, index) => <td key={index} style={{ ...cellStyle, ...cell.style }}>{cell.content}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type BillingView = 'account' | 'payouts' | 'getPaid' | 'tax';

export default function BillingClient({ view = 'account' }: { view?: BillingView }) {
  const { formatCents } = useMoneyFormat();
  const fmt = useFormat();
  const t = useTranslations('billing');
  const planName = usePlanName();
  const locale = useLocale();
  const tenant = getStoredTenant();
  // `Tenant.id` is a string in the stored session; every billing route keys on
  // the numeric id, so the narrowing happens once here rather than at four calls.
  const tenantId = tenant?.id != null ? Number(tenant.id) : null;

  const [subscription, setSubscription] = useState<BillingSubscription | null>(null);
  const [card, setCard] = useState<CardValidationState | null>(null);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [receivables, setReceivables] = useState<OpenReceivable[]>([]);
  const [paidCents, setPaidCents] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const money = useCallback(
    (cents: number, currency = 'USD') =>
      formatCents(cents, { currency, locale }),
    [locale],
  );
  const date = useCallback(
    (iso: string) => fmt.dateWith(iso, { year: 'numeric', month: 'short', day: 'numeric' }),
    [locale],
  );

  useEffect(() => {
    if (tenantId == null) return;
    // Both reads are independent, so they go out together rather than in series.
    void Promise.allSettled([billingApi.subscription(tenantId), cardValidationApi.get(tenantId)])
      .then(([subResult, cardResult]) => {
        if (subResult.status === 'fulfilled') setSubscription(subResult.value);
        else setError(subResult.reason instanceof Error ? subResult.reason.message : t('loadFailed'));
        if (cardResult.status === 'fulfilled') setCard(cardResult.value);
      });
  }, [t, tenantId]);

  const loadPayouts = useCallback(async () => {
    try {
      const result = await payoutsApi.history();
      setPayouts(result.payouts);
      setPaidCents(result.paidCents);
    } catch { /* the destinations still render; history is additive */ }
  }, []);

  /** The receivables beside the merchant panel. Loaded only on the view that
   *  renders them, exactly as the payout history is — a tab nobody opened must
   *  not cost a query. */
  const loadReceivables = useCallback(async () => {
    try {
      setReceivables(await openReceivables());
    } catch { /* the merchant panel still renders; the list is additive */ }
  }, []);

  useEffect(() => { if (view === 'payouts') void loadPayouts(); }, [loadPayouts, view]);
  useEffect(() => { if (view === 'getPaid') void loadReceivables(); }, [loadReceivables, view]);

  const startCardValidation = async () => {
    if (tenantId == null) return;
    setBusy(true); setError('');
    try {
      const result = await cardValidationApi.start(tenantId, {
        successUrl: `${window.location.origin}/billing?card=1`,
        cancelUrl: `${window.location.origin}/billing`,
      });
      if (result.checkoutUrl) window.location.href = result.checkoutUrl;
      else setCard(await cardValidationApi.get(tenantId));
    } catch (cause) {
      setError(faultText(cause, t('cardFailed')));
    } finally {
      setBusy(false);
    }
  };

  const subTabs: IndexItem[] = [
    { id: 'account', label: t('accountTab'), icon: '💳', href: '/billing' },
    { id: 'payouts', label: t('payoutsTab'), icon: '🏦', href: '/billing/payouts' },
    { id: 'getPaid', label: t('getPaidTab'), icon: '📥', href: '/billing/get-paid' },
    { id: 'tax', label: t('taxTab'), icon: '🧾', href: '/billing/tax' },
  ];

  const renderAccount = () => (
    <>
      <Section title={t('planTitle')}>
        {subscription ? (
          <div style={{ display: 'grid', gap: 2 }}>
            <Line label={t('plan')} value={planName(subscription.effectivePlan)} />
            <Line label={t('status')} value={subscription.billingStatus} />
            <Line label={t('cycleLabel')} value={subscription.billingCycle ? t(`cycle.${subscription.billingCycle}`) : t('none')} />
            <Line label={t('seats')} value={subscription.seatCount == null ? t('none') : String(subscription.seatCount)} />
            <Line label={t('billingEmail')} value={subscription.billingEmail ?? t('none')} />
          </div>
        ) : (
          <p style={mutedText}>{tenantId == null ? t('noWorkspace') : t('loading')}</p>
        )}
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {/* The brochure is a LINK from the console, never the console itself. */}
          <Link
            href="/pricing"
            style={{
              padding: '6px 12px', fontSize: 'var(--font-size-small)', fontWeight: 600, minHeight: 34, display: 'inline-flex', alignItems: 'center',
              background: 'var(--surface-interactive)', color: 'var(--text-primary)',
              border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', textDecoration: 'none',
            }}
          >
            {t('comparePlans')} →
          </Link>
        </div>
      </Section>
      <ManagedAgentHostPanel tenantId={tenantId ?? undefined} />
      <ApiBalanceCard />

      <Section title={t('paymentMethodTitle')} intro={t('paymentMethodIntro')} introGap={12}>
        {card?.validated ? (
          <Line label={t('cardOnFile')} value={`${card.brand ?? t('card')} •••• ${card.last4 ?? '····'}`} />
        ) : (
          <p style={{ ...mutedText, margin: '0 0 12px' }}>{t('noCard')}</p>
        )}
        <RoleGate capability="billing.manage">
          <Button size="sm" variant={card?.validated ? 'ghost' : 'primary'} loading={busy} onClick={() => void startCardValidation()}>
            {card?.validated ? t('replaceCard') : t('addCard')}
          </Button>
        </RoleGate>
      </Section>
    </>
  );

  /**
   * Money coming IN.
   *
   * The merchant account and the receivables that depend on it, on one screen,
   * because the question they answer together is the only one worth asking here:
   * "can I take a payment, and who has not paid me". A merchant panel with no
   * receivables beside it is a settings toggle; the list is what makes it a
   * console.
   */
  const renderGetPaid = () => (
    <>
      <Section title={t('merchantTitle')} intro={t('merchantIntro')}>
        <MerchantAccount returnTo="/billing/get-paid" onChanged={() => void loadReceivables()} />
      </Section>

      <Section title={t('collectionsTitle')} intro={t('collectionsIntro')}>
        <CollectionsWorklist onChased={() => void loadReceivables()} />
      </Section>

      <Section title={t('receivablesTitle')}>
        {receivables.length === 0 ? (
          <p style={mutedText}>{t('noReceivables')}</p>
        ) : (
          <DataTable
            headings={[t('colInvoice'), t('colCustomer'), t('colOutstanding'), t('colDue'), t('colAge')]}
            minWidth={480}
            rows={receivables.map((invoice) => ({
              key: invoice.reference,
              cells: [
                { content: invoice.reference, style: NOWRAP },
                { content: invoice.customerName },
                { content: fmt.number(invoice.outstanding, { style: 'currency', currency: invoice.currency }), style: { ...NOWRAP, color: 'var(--text-primary)', fontWeight: 600 } },
                { content: invoice.dueAtISO ? date(invoice.dueAtISO) : t('none'), style: NOWRAP },
                // Overdue is the only state worth colouring: a current invoice is not news.
                { content: invoice.ageingDays > 0 ? t('daysOverdue', { count: invoice.ageingDays }) : t('current'), style: { ...NOWRAP, color: invoice.ageingDays > 0 ? 'var(--coral-bright)' : 'var(--text-muted)' } },
              ],
            }))}
          />
        )}
      </Section>
    </>
  );

  const renderPayouts = () => (
    <>
      <Section title={t('destinationsTitle')} intro={t('destinationsIntro')}>
        <PayoutConnections returnTo="/billing/payouts" onChanged={() => void loadPayouts()} />
      </Section>

      <Section title={t('historyTitle')}>
        <div style={{ ...rowStyle, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10, marginBottom: 6 }}>
          <span style={{ color: 'var(--text-muted)' }}>{t('totalPaid')}</span>
          <span style={{ color: 'var(--text-primary)', fontWeight: 700 }}>{money(paidCents)}</span>
        </div>
        {payouts.length === 0 ? (
          <p style={mutedText}>{t('noPayouts')}</p>
        ) : (
          <DataTable
            headings={[t('colDate'), t('colAmount'), t('colProvider'), t('colStatus')]}
            minWidth={420}
            rows={payouts.map((payout) => ({
              key: payout.id,
              cells: [
                { content: date(payout.occurredAtISO), style: NOWRAP },
                { content: money(payout.amountCents), style: { color: 'var(--text-primary)', fontWeight: 600 } },
                { content: payout.provider },
                { content: payout.status },
              ],
            }))}
          />
        )}
      </Section>
    </>
  );

  return (
    <PageContainer width="readable" style={{ padding: '32px 40px' }} privacy="block">
      <h1 style={{ fontSize: 'var(--font-size-page-title)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>{t('title')}</h1>
      <p style={{ fontSize: 'var(--font-size-body)', color: 'var(--text-muted)', margin: '0 0 20px' }}>{t('intro')}</p>
      <DestinationIndex items={subTabs} activeId={view} ariaLabel={t('subnavLabel')} />
      <PrepaidReturnNotice />
      {error && <p role="alert" style={{ color: 'var(--coral-bright)', fontSize: 'var(--font-size-body)', marginBottom: 14 }}>{error}</p>}
      {view === 'payouts' ? renderPayouts()
        : view === 'getPaid' ? renderGetPaid()
        : view === 'tax' ? <TaxCenter />
        : renderAccount()}
    </PageContainer>
  );
}
