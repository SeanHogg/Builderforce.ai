/**
 * Custom domains on a published site: COMING SOON, with the demand counted (HOST-G016).
 *
 * The platform-hosted flow (claim → TXT proof → Cloudflare for SaaS certificate)
 * is retired: on the $0 platform there is no Cloudflare for SaaS, so a verified
 * domain could only ever park at "issuing certificate". The direction is an
 * own-account proxy — a small Worker the person deploys to THEIR Cloudflare
 * account, forwarding to `<sub>.builderforce.ai` — built once demand warrants it.
 *
 * Until then choosing "Use your own domain" records that this person wants it
 * (once per person, see `../marketing/featureInterest.ts`) and answers with the
 * coming-soon state plus the address the site is live on meanwhile.
 */

import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { ActorIdentity } from '../activity/activityLog';
import { getUserEmails } from '../knowledge/knowledgeNotifier';
import { getFeatureInterest, registerFeatureInterest, type PlatformFeature } from '../marketing/featureInterest';
import { liveSiteHost } from './siteHosting';
import { siteForProject } from './siteTraffic';

/** The `featureInterest` key custom-domain demand is counted under. */
export const CUSTOM_DOMAIN_FEATURE: PlatformFeature = 'platform:custom-domain';

export interface CustomDomainComingSoon {
  status: 'coming_soon';
  /** True once this person has asked for custom domains. */
  interested: boolean;
  registeredAt: string | null;
  /** Where the site answers meanwhile. */
  url: string;
}

export type CustomDomainResult =
  | { ok: true; state: CustomDomainComingSoon }
  | { ok: false; status: 403 | 404; error: string };

export interface CustomDomainCaller {
  tenantId: number;
  userId: string;
  projectId: number;
}

const NO_SITE: CustomDomainResult = { ok: false, status: 404, error: 'This project has no published site yet.' };

/** The site's address and the caller's account email (null for a caller that is not a person). */
async function siteAndEmail(db: Db, caller: CustomDomainCaller): Promise<{ url: string; email: string | null } | null> {
  const site = await siteForProject(db, caller.tenantId, caller.projectId);
  if (!site) return null;
  const [email] = await getUserEmails(db, caller.tenantId, [caller.userId]);
  return { url: `https://${liveSiteHost(site)}`, email: email ?? null };
}

/** The panel's read: coming soon, and whether this person already asked. */
export async function customDomainState(db: Db, caller: CustomDomainCaller): Promise<CustomDomainResult> {
  const found = await siteAndEmail(db, caller);
  if (!found) return NO_SITE;
  const interest = found.email
    ? await getFeatureInterest(db, CUSTOM_DOMAIN_FEATURE, found.email)
    : { interested: false, registeredAt: null };
  return { ok: true, state: { status: 'coming_soon', ...interest, url: found.url } };
}

/** "Use your own domain": record the interest (idempotent per person) and answer coming soon. */
export async function requestCustomDomain(
  env: Env,
  db: Db,
  caller: CustomDomainCaller & { actor: ActorIdentity },
): Promise<CustomDomainResult> {
  const found = await siteAndEmail(db, caller);
  if (!found) return NO_SITE;
  if (!found.email) return { ok: false, status: 403, error: 'Only a signed-in workspace member can ask for a custom domain.' };
  const interest = await registerFeatureInterest(env, db, {
    feature: CUSTOM_DOMAIN_FEATURE,
    tenantId: caller.tenantId,
    email: found.email,
    actor: caller.actor,
    source: `project:${caller.projectId}`,
    projectId: caller.projectId,
  });
  return { ok: true, state: { status: 'coming_soon', ...interest, url: found.url } };
}
