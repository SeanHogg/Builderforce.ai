import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';
import { LOCALES, type Locale } from '@/i18n/config';
import { ADMIN_GROUP_META, resolveAdminRoute } from '@/lib/adminGroups';
import { ADD_ON_STATUSES, MANAGED_HOST_ACTIONS, MANAGED_HOST_STATUSES, statusKey } from './managedAgentHostActions';

/**
 * The Managed AgentHost panel and the admin nav resolve copy through registries the
 * literal-call key guard cannot see: every key they reference must be a string in
 * every locale catalog (catalog parity alone would pass a key missing from all five).
 */
const CATALOGS: Record<Locale, Record<string, unknown>> = { en, zh, es, fr, de } as never;

const KEYS = [
  ...MANAGED_HOST_ACTIONS.flatMap((action) => [action.labelKey, action.hintKey]),
  ...MANAGED_HOST_STATUSES.map(statusKey),
  ...ADD_ON_STATUSES.map((status) => `addOnStatus.${status}`),
].map((key) => `admin.managedAgentHosts.${key}`)
  .concat(ADMIN_GROUP_META.flatMap((group) => group.subs.map((sub) => `admin.sub.${sub.subKey}`)))
  .concat(['free', 'pro', 'teams'].map((tier) => `planBadge.tier.${tier}`));

function lookup(catalog: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);
}

describe('Managed AgentHost panel registries', () => {
  for (const locale of LOCALES) {
    it(`resolve every key in ${locale}`, () => {
      expect(KEYS.filter((key) => typeof lookup(CATALOGS[locale], key) !== 'string')).toEqual([]);
    });
  }

  it('offers only the moves the API allows (pending → provisioning → active | failed)', () => {
    expect(MANAGED_HOST_ACTIONS.map((action) => `${action.from}>${action.to}`)).toEqual(['pending>provisioning', 'provisioning>active', 'provisioning>failed']);
    expect(MANAGED_HOST_ACTIONS.filter((action) => action.needsAgentHostId).map((action) => action.to)).toEqual(['active']);
  });

  it('is registered under the billing (Growth) group', () => {
    const route = resolveAdminRoute('growth', 'managed-agent-hosts');
    expect(route.group.id).toBe('growth');
    expect(route.sub.subKey).toBe('managedAgentHosts');
  });
});
