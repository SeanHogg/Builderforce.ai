import { text } from './adsNormalize';
import type { AdStatus } from './adsProviders';

const common = { ACTIVE: 'active', PAUSED: 'paused', ARCHIVED: 'archived' } as const;
const completed = { ...common, COMPLETED: 'ended' } as const;
const standard = { active: 'ACTIVE', paused: 'PAUSED', draft: 'PAUSED', archived: 'ARCHIVED', ended: 'ARCHIVED' };

function networkStatus(
  incoming: Record<string, AdStatus>, outgoing: Partial<Record<AdStatus, string>>, caseSensitive = false,
) {
  return {
    toStatus(raw: unknown): AdStatus {
      const value = text(raw);
      const key = caseSensitive ? value : value.toUpperCase();
      return Object.hasOwn(incoming, key) ? incoming[key]! : 'draft';
    },
    fromStatus(value: AdStatus | undefined) {
      return value && Object.hasOwn(outgoing, value) ? outgoing[value] : undefined;
    },
  };
}

export const linkedinStatus = networkStatus({ ...completed, CANCELED: 'archived' }, { ...standard, draft: 'DRAFT' });
export const metaStatus = networkStatus({ ...common, DELETED: 'archived' }, { ...standard, draft: undefined });
export const microsoftStatus = networkStatus({
  Active: 'active', Paused: 'paused', BudgetPaused: 'paused', BudgetAndManualPaused: 'paused',
  Expired: 'ended', Deleted: 'archived',
}, { active: 'Active', paused: 'Paused', draft: 'Paused', archived: 'Deleted', ended: 'Deleted' }, true);
export const pinterestStatus = networkStatus(completed, standard);
export const redditStatus = networkStatus({ ...completed, DELETED: 'archived' }, standard);
export const snapchatStatus = pinterestStatus;
export const xStatus = networkStatus({ ...common, EXPIRED: 'ended', DELETED: 'archived' }, { ...standard, archived: 'DELETED', ended: 'DELETED' });
