/**
 * Search, funding filters and the grouped model list: the ONE list behind every model line of the Agents tab (the chat's own
 * model and each Manual role BuilderForce holds). What the account state does not offer (the pool catalogue to a free viewer,
 * every account row to a signed-out one) is never listed; a viewer who may not choose sees the short list with no search.
 */
import { useMemo, useState, type ReactNode } from 'react';
import {
  filterModelItems,
  groupModelItems,
  MODEL_CATEGORIES,
  modelCategoryLabel,
  type ModelCategory,
  type ModelIdentityContext,
  type ModelItem,
  type ViewerTier,
} from '@seanhogg/builderforce-brain-embedded';
import { ModelGroupList } from './ModelGroupList';
import type { PromptOptionsLabels } from './types';

type Filter = 'all' | ModelCategory;

export interface ModelChoiceListProps {
  items: readonly ModelItem[];
  tier: ViewerTier;
  identity: ModelIdentityContext;
  /** The viewer's entitlement is unknown yet: the list must not claim the pool needs PRO. */
  identityPending?: boolean;
  labels: PromptOptionsLabels;
  activeKey: string;
  /** The host's on-device store: drawn as its own list, so its rows (`keys`) are not repeated beside it. */
  device?: { keys: ReadonlySet<string>; list: ReactNode };
  onPick: (item: ModelItem) => void;
}

export function ModelChoiceList({ items, tier, identity, identityPending = false, labels, activeKey, device, onPick }: ModelChoiceListProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const searchable = identity.canChoose && tier !== 'signedOut';
  const hasDevice = !!device;
  const categories = useMemo(
    () => MODEL_CATEGORIES.filter((category) => items.some((item) => item.category === category) || (category === 'local' && hasDevice)),
    [items, hasDevice],
  );
  const store = !searchable || filter === 'local' ? device : undefined;
  const storeKeys = store?.keys;
  const sections = useMemo(() => {
    const matching = searchable ? filterModelItems([...items], labels, query, filter) : items;
    const shown = new Set(matching.filter((item) => !storeKeys?.has(item.key)).map((item) => item.key));
    return groupModelItems(items, tier)
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => shown.has(item.key)),
        poolPinsLocked: section.poolPinsLocked && !identityPending,
      }))
      .filter((section) => section.items.length > 0 || section.poolPinsLocked);
  }, [searchable, items, labels, query, filter, storeKeys, tier, identityPending]);

  return (
    <>
      {searchable && (
        <>
          <input
            className="bf-pmenu__search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={labels.searchModels}
            aria-label={labels.searchModels}
          />
          <div className="bf-pmenu__filters" role="group" aria-label={labels.filterModels}>
            {(['all', ...categories] as Filter[]).map((category) => (
              <button
                key={category}
                type="button"
                className={`bf-pmenu__filter${filter === category ? ' is-active' : ''}`}
                aria-pressed={filter === category}
                onClick={() => setFilter(category)}
              >
                {category === 'all' ? labels.all : modelCategoryLabel(category, labels)}
              </button>
            ))}
          </div>
        </>
      )}
      {sections.length > 0 && <ModelGroupList sections={sections} activeKey={activeKey} labels={labels} onPick={onPick} />}
      {/* The locked pool section stays through a search, so count matching rows, not sections. */}
      {searchable && !store && sections.every((section) => section.items.length === 0) && <div className="bf-pmenu__empty">{labels.noModels}</div>}
      {store?.list}
    </>
  );
}
