/**
 * The ONE address rule for a hosted site (HOST-G016): every builder that hands a site's
 * host out — form endpoints, the backend base URL, ticket emails, replay origins, the
 * coming-soon "live at" — goes through {@link liveSiteHost} / {@link liveCustomDomain}.
 */
import { HOSTING_APEX } from './siteHosting';

/** The custom-domain columns an address builder needs. */
export interface SiteAddressFields {
  subdomain: string;
  customDomain: string | null;
  customDomainStatus: string | null;
}

/**
 * The site's custom hostname ONLY when it is `active` (ownership proven AND a
 * certificate issued) — the same rule `lookupSiteByCustomDomain` serves by.
 * A claimed-but-unverified hostname is never an address: handing it out (a form
 * endpoint, an email link, an allowed origin) points people at a host that does
 * not serve this site, or that someone else controls.
 */
export function liveCustomDomain(site: Pick<SiteAddressFields, 'customDomain' | 'customDomainStatus'>): string | null {
  return site.customDomain && site.customDomainStatus === 'active' ? site.customDomain : null;
}

/** The host a site answers on: its live custom domain, else `<sub>.builderforce.ai`. */
export function liveSiteHost(site: SiteAddressFields): string {
  return liveCustomDomain(site) ?? `${site.subdomain}.${HOSTING_APEX}`;
}
