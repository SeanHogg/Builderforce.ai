import { useSyncExternalStore } from 'react';
import type { Stage } from '@/lib/navGroups';
import { readLocalJson, storageSubscription, writeLocalJson } from '@/lib/storage';

/** Persisted per area, separately from the rail's own collapsed state — a
 *  collapsed AREA inside an expanded rail is a different intention from a
 *  collapsed rail, so neither may infer the other. */
const COLLAPSE_KEY = 'bf-nav-stage-collapsed';
const COLLAPSE_EVENT = 'bf-nav-stage-collapsed-change';

const subscribe = storageSubscription(COLLAPSE_KEY, COLLAPSE_EVENT);
/** Every area open: what the server renders, and the first client paint with it. */
const NOTHING_FOLDED = '{}';
/** The choice where storage refused it: it still holds for this visit. */
let unsaved: Record<string, boolean> | null = null;
const readFolded = () => JSON.stringify(unsaved ?? readLocalJson<Record<string, boolean>>(COLLAPSE_KEY) ?? {});

/** Which areas of the rail are folded, remembered between visits. */
export function useAreaCollapse(): { folded: Record<string, boolean>; toggle: (stage: Stage) => void } {
  const stored = useSyncExternalStore(subscribe, readFolded, () => NOTHING_FOLDED);
  const folded = JSON.parse(stored) as Record<string, boolean>;
  const toggle = (stage: Stage) => {
    const next = { ...folded, [stage]: !folded[stage] };
    unsaved = writeLocalJson(COLLAPSE_KEY, next) ? null : next;
    window.dispatchEvent(new Event(COLLAPSE_EVENT));
  };
  return { folded, toggle };
}
