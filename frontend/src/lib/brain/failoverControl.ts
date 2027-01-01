// No `'use client'`: a pure builder, not a component.
/**
 * PRD 51 D3 on the web: the wiring brain-ui's ONE `FailoverControl` is mounted with in the
 * model picker. The value is the person's account preference (`useBrainAccountPreferences`,
 * persisted through `/api/account/brain-preferences` — the same row the editor reads); the
 * copy is the web catalog's `brain.failover*` keys.
 */
import type { PromptOptionsFailover, FailoverLabels } from '@seanhogg/builderforce-brain-ui';
import type { FailoverSettings } from '@seanhogg/builderforce-brain-embedded';

/** `FailoverLabels` field → the `brain.*` message key that words it. */
export const FAILOVER_LABEL_KEYS: Readonly<Record<keyof FailoverLabels, string>> = {
  autoSelect: 'failoverAutoSelect',
  autoSelectHint: 'failoverAutoSelectHint',
  listHeading: 'failoverListHeading',
  listEmpty: 'failoverListEmpty',
  addModel: 'failoverAddModel',
  listFull: 'failoverListFull',
  accountOrder: 'failoverAccountOrder',
  cloudOrder: 'failoverCloudOrder',
  moveUp: 'failoverMoveUp',
  moveDown: 'failoverMoveDown',
  remove: 'failoverRemove',
};

export function buildWebFailover(
  settings: FailoverSettings,
  onChange: (next: FailoverSettings) => void,
  t: (key: string) => string,
): PromptOptionsFailover {
  const labels = Object.fromEntries(
    (Object.entries(FAILOVER_LABEL_KEYS) as [keyof FailoverLabels, string][]).map(([field, key]) => [field, t(key)]),
  ) as unknown as FailoverLabels;
  return { settings, onChange, labels };
}
