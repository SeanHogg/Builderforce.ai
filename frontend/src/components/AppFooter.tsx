import { useState } from 'react';
import Link from 'next/link';
import { BrandLockup } from '@/components/BrandLockup';
import { useTranslations } from 'next-intl';
import { useLegalDocs } from './legal/useLegalDocs';
import LegalDocModal, { type LegalDocType } from './legal/LegalDocModal';
import LegalDocLink from './legal/LegalDocLink';
import ProductUpdatesTrigger from './releaseNotes/ProductUpdatesTrigger';
import { BRAND } from '@/lib/content/brand';
import { useCopyrightYear } from '@/lib/content/useCopyrightYear';
import { destTitleKey, footerColumns } from '@/lib/publicDestinations';
import { seatHueVar } from '@/lib/seats';
import dynamic from 'next/dynamic';
import { optionalSurface } from './recoverableSurface';

// Marketing-only (`variant="full"`); loaded on demand so the footer every route
// mounts does not pull the marketing trust module into first paint.
const HonestyPledge = optionalSurface(() => dynamic(() => import('./marketing/TrustSignals').then((m) => m.HonestyPledge)));

/**
 * The single canonical site footer.
 *
 * - `variant="legal"` (default) — the slim version + Terms/Privacy strip used by
 *   the sidebar-less auth screens (login/register), where vertical space is
 *   constrained.
 * - `variant="full"` — the same legal strip PLUS the marketing brand block
 *   (mascot + SEO summary) and grouped link columns (`FOOTER_COLUMNS`).
 *   Rendered once by `PublicShell` so every marketing/browse route shares ONE
 *   footer instead of stacking a per-page `.lp-footer`/`.pp-footer`/`.cmp-footer`.
 *
 * The marketing (`full`) footer markup uses the `global-footer-*` classes in
 * `globals.css`; the mascot retired from the homepage hero lives here now.
 */
export default function AppFooter({ variant = 'legal' }: { variant?: 'legal' | 'full' }) {
  const { appVersion, apiVersion, legal, termsVersion, privacyVersion } = useLegalDocs();
  const t = useTranslations('footer');
  const year = useCopyrightYear();
  // Column titles are the footer's own copy; the LINK labels are the
  // destination's, wherever the registry keeps it. Same rule as the header.
  const tRoot = useTranslations();
  const [modalType, setModalType] = useState<LegalDocType | null>(null);

  // Version + legal strip. Rendered under the copyright credit in the marketing
  // (`full`) footer; rendered as its own bottom row in the slim (`legal`) footer.
  const versionStrip = (
    <div className={`global-footer-inner${variant === 'legal' ? ' global-footer-inner--legal' : ''}`}>
      {variant === 'legal' && (
        <span className="global-footer-copyright">{BRAND.name} © {year}</span>
      )}
      <ProductUpdatesTrigger
        appVersion={appVersion}
        apiVersion={apiVersion}
        className="global-footer-link"
      />
      <div className="global-footer-links">
        <button type="button" onClick={() => window.dispatchEvent(new Event('builderforce:cookie-preferences'))} className="global-footer-link">{t('cookies')}</button>
        <Link href="/legal/subprocessors" className="global-footer-link">{t('subprocessors')}</Link>
        <Link href="/legal/accessibility" className="global-footer-link">{t('accessibility')}</Link>
        <Link href="/legal/third-party" className="global-footer-link">{t('thirdParty')}</Link>
        <LegalDocLink
          type="terms"
          docVersion={termsVersion}
          className="global-footer-link"
          onOpen={setModalType}
        />
        <LegalDocLink
          type="privacy"
          docVersion={privacyVersion}
          className="global-footer-link"
          onOpen={setModalType}
        />
      </div>
    </div>
  );

  return (
    <>
      <footer className="global-footer">
        {variant === 'full' && (
          <div className="global-footer-full">
            <div className="global-footer-brand">
              <BrandLockup
                href="/"
                label={`${BRAND.name} home`}
                size={32}
                className="global-footer-brand-mark"
                markClassName="global-footer-mascot"
              >
                <span>{BRAND.name}</span>
              </BrandLockup>
              <p className="global-footer-summary">{tRoot('marketing.content.quotable.creativeCanvas')}</p>
              {/* On every marketing page: the techniques we refuse, stated where
                  a reader can hold the rest of the site to them. */}
              <HonestyPledge />
              <p className="global-footer-credit">
                {t('builtBy')}{' '}
                {/* An in-app route now, so it navigates in place rather than opening a tab
                    on another domain — the profile it lands on IS the résumé. */}
                <Link href={BRAND.founder.path}>{BRAND.founder.name}</Link>{' '}
                · {BRAND.name} © {year}
              </p>
              {versionStrip}
            </div>

            {/* Four projections of the destination registry, not a fifth list.
                It WAS a fifth list, and it showed: the storefront was "Workforce
                Registry" here and "Marketplace" everywhere else, and the column
                still offered an `/agents` destination that had been folded into
                it. A footer link now cannot name a place the product does not. */}
            <nav className="global-footer-cols" aria-label={t('navLabel')}>
              {footerColumns().map((col) => (
                <div key={col.titleKey} className="global-footer-col">
                  <h3>{t(col.titleKey)}</h3>
                  <ul>
                    {col.links.map((l) => (
                      <li key={l.id}>
                        <Link
                          href={l.marketingHref}
                          style={{ '--seat': `var(${seatHueVar(l.seat)})` } as React.CSSProperties}
                        >
                          {tRoot(destTitleKey(l))}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
        )}

        {variant === 'legal' && versionStrip}
      </footer>

      <LegalDocModal type={modalType} legal={legal} onClose={() => setModalType(null)} />
    </>
  );
}
