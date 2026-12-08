/**
 * The publisher's claimed domain while it waits on its DNS TXT record: a "Check now" button and a
 * quiet re-read while the page is open (`usePolledResource` at the `DOMAIN_CHECK_POLL` cadence; the GET runs the lazy
 * `publisher-domains` check on the server). Renders nothing once the domain is verified or unclaimed.
 */
import { useTranslations } from 'next-intl';
import { developerApi, type Publisher } from '@/lib/builderforceApi';
import { usePolledResource } from '@/hooks/usePolledResource';
import { DOMAIN_CHECK_POLL } from '@/lib/polling/pollPolicy';
import { buttonQuiet, muted } from './portalStyles';

type Props = {
  publisher: Publisher;
  busy: string | null;
  onRun: (key: string, fn: () => Promise<unknown>) => Promise<void>;
};

export function PublisherDomainCheck({ publisher, busy, onRun }: Props) {
  const t = useTranslations('developerPortal.publish');
  const pending = Boolean(publisher.domain) && publisher.state === 'unverified';

  usePolledResource(async (signal) => {
    const next = await developerApi.publisher();
    // Verified meanwhile: reload the portal once so the badge and the gated actions follow.
    if (!signal.aborted && next && next.state !== 'unverified') await onRun('domain-verified', async () => undefined);
  }, { ...DOMAIN_CHECK_POLL, enabled: pending });

  if (!pending || !publisher.domain) return null;
  return (
    <p style={{ ...muted, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <span>{t('domainPending', { domain: publisher.domain })}</span>
      <button
        type="button"
        style={buttonQuiet}
        disabled={busy === 'check-domain'}
        onClick={() => void onRun('check-domain', () => developerApi.checkDomain())}
      >
        {t('checkDomainNow')}
      </button>
    </p>
  );
}
