/** Overview: plan and billing, legacy limits, Stripe ids, wallets, storage and owners. */
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import type { TenantOverview } from '@/lib/adminTenantDetailApi';
import { usePlanName } from '@/lib/usePlanName';
import { billingStatusKey, walletLabelKey, WALLET_DENOMINATION } from './tenantDetailLabels';
import { useLedgerAmount } from './useLedgerAmount';

const STRIPE_CUSTOMER_URL = 'https://dashboard.stripe.com/customers/';
const STRIPE_SUBSCRIPTION_URL = 'https://dashboard.stripe.com/subscriptions/';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="health-label">{label}</div>
      <div className="ui-text-body">{children}</div>
    </div>
  );
}

export default function TenantOverviewTab({ overview }: { overview: TenantOverview }) {
  const t = useTranslations('admin.tenantDetail.overview');
  // Registry keys (`tenantDetailLabels.ts`) are relative to the drawer's namespace.
  const label = useTranslations('admin.tenantDetail');
  const fmt = useFormat();
  const planName = usePlanName();
  const ledgerAmount = useLedgerAmount();
  const { tenant, legacyLimits, stripe, wallets, storage, owners } = overview;
  const megabytes = (bytes: number) => fmt.number(bytes / 1_000_000, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 0 });
  const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section style={grid} aria-label={t('billingHeading')}>
        <Fact label={t('planLabel')}>{t('planValue', { plan: planName(tenant.plan), effective: planName(tenant.effectivePlan) })}</Fact>
        <Fact label={t('billingStatusLabel')}>{label(billingStatusKey(tenant.billingStatus))}</Fact>
        <Fact label={t('trialLabel')}>
          {tenant.trialEndsAt ? t(tenant.isTrialing ? 'trialActive' : 'trialEnded', { date: fmt.date(tenant.trialEndsAt) }) : t('noTrial')}
        </Fact>
        <Fact label={t('seatsLabel')}>{tenant.seatCount == null ? t('notSet') : fmt.number(tenant.seatCount)}</Fact>
        <Fact label={t('cycleLabel')}>{tenant.billingCycle ? t(`cycle.${tenant.billingCycle}`) : t('notSet')}</Fact>
        <Fact label={t('billingEmailLabel')}>{tenant.billingEmail ?? t('notSet')}</Fact>
      </section>

      <section style={grid} aria-label={t('limitsHeading')}>
        <Fact label={t('limitsHeading')}>
          {legacyLimits.onLegacyLimits
            ? (legacyLimits.limitsEffectiveFrom ? t('legacyUntil', { date: fmt.date(legacyLimits.limitsEffectiveFrom) }) : t('legacy'))
            : t('currentLimits')}
        </Fact>
        <Fact label={t('tokenOverrideLabel')}>
          {legacyLimits.tokenDailyLimitOverride == null ? t('notSet')
            : legacyLimits.tokenDailyLimitOverride < 0 ? t('unlimited') : fmt.number(legacyLimits.tokenDailyLimitOverride)}
        </Fact>
        <Fact label={t('premiumOverrideLabel')}>{legacyLimits.premiumOverride ? t('yes') : t('no')}</Fact>
      </section>

      <section aria-label={t('stripeHeading')}>
        <div className="health-label">{t('stripeHeading')}</div>
        {stripe.customerIds.length === 0 ? <p className="text-muted ui-text-small">{t('noCustomer')}</p> : (
          <ul className="ui-text-body" style={{ margin: '4px 0 0', paddingInlineStart: 20 }}>
            {stripe.customerIds.map((id) => (
              <li key={id}>
                <code>{id}</code>{' '}
                <a href={`${STRIPE_CUSTOMER_URL}${encodeURIComponent(id)}`} target="_blank" rel="noopener noreferrer">{t('openInStripe')}</a>
              </li>
            ))}
            {stripe.subscriptionId && (
              <li>
                {t('subscriptionLabel')} <code>{stripe.subscriptionId}</code>{' '}
                <a href={`${STRIPE_SUBSCRIPTION_URL}${encodeURIComponent(stripe.subscriptionId)}`} target="_blank" rel="noopener noreferrer">{t('openInStripe')}</a>
              </li>
            )}
          </ul>
        )}
      </section>

      <section style={grid} aria-label={t('walletsHeading')}>
        {wallets.map((wallet) => (
          <Fact key={wallet.kind} label={label(walletLabelKey(wallet.kind))}>
            <span data-testid={`wallet-${wallet.kind}`} style={{ color: wallet.balance < 0 ? 'var(--warning)' : undefined }}>
              {ledgerAmount(wallet.balance, WALLET_DENOMINATION[wallet.kind])}
            </span>
          </Fact>
        ))}
        <Fact label={t('storageLabel')}>
          {!storage ? t('storageUnmeasured')
            : storage.capBytes < 0 ? t('storageUnlimited', { used: megabytes(storage.usedBytes) })
              : t('storageUsage', { used: megabytes(storage.usedBytes), cap: megabytes(storage.capBytes), pct: fmt.percent(storage.capBytes > 0 ? storage.usedBytes / storage.capBytes : 0, 0) })}
        </Fact>
      </section>

      <section aria-label={t('ownersHeading')}>
        <div className="health-label">{t('ownersHeading')}</div>
        {owners.length === 0 ? <p className="text-muted ui-text-small">{t('noOwners')}</p> : (
          <ul className="ui-text-body" style={{ margin: '4px 0 0', paddingInlineStart: 20 }}>
            {owners.map((owner) => (
              <li key={owner.userId}>{owner.displayName ? `${owner.displayName} · ` : ''}<a href={`mailto:${owner.email}`}>{owner.email}</a></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
