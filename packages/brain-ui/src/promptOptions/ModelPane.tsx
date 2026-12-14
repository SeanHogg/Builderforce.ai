/**
 * The `/` menu's MODEL tab — what is running this turn, and every route that could:
 * the search box, the funding filter chips (All · Auto · On this device · BYO · Free ·
 * Paid · Configured) and the list.
 *
 * The on-device chip carries two kinds of row (a hosted runtime reached from this machine - Kimi Code - is not one: it is the person's own
 * account, listed under BYO with a tooltip that says the model does not run here). Models a runtime on this machine already
 * serves (Ollama, `bfi serve`…) are ordinary rows. Models a PAGE engine can run (WebGPU
 * `bfi`, WebLLM) come from the host's local model store with a state each — download,
 * progress, ready, unsupported — and a downloaded one joins the ordinary rows too, so
 * it is listed under All and named as the model in use once pinned. Picking either kind
 * calls the SAME `onChange` a cloud model does: a pin is a pin, whoever serves it. A pick
 * also moves the inference mode with it (`inferenceModeForModelPick`) — a model picked
 * under Hybrid is only TRIED, so picking one selects Specific, and Auto returns to Hybrid.
 *
 * An on-device model spends nothing and needs no plan, so the store's list is offered
 * even to a viewer the plan does not let pin a catalog model — and once such a viewer
 * has pinned one, the Auto row is offered beside it, so the pin is never a one-way door.
 */
import { useMemo, useState } from 'react';
import {
  activeModelKey,
  buildModelItems,
  filterModelItems,
  groupModelItems,
  inferenceModeForModelPick,
  MODEL_CATEGORIES,
  modelCategoryLabel,
  withReadyPageModels,
  type ChatModelOptions,
  type ChatModelSelection,
  type LocalModelStore,
  type ModelCategory,
  type ModelIdentityContext,
  type ModelItem,
  type ViewerTier,
} from '@seanhogg/builderforce-brain-embedded';
import { ModelGroupList, ModelOption } from './ModelGroupList';
import { LocalModelList } from '../localModels/LocalModelList';
import { useLocalModels } from '../localModels/useLocalModels';
import type { PromptOptionsInferenceMode } from '../inferenceMode/types';
import type { PromptOptionsLabels } from './types';
import { FailoverControl, type PromptOptionsFailover } from './FailoverControl';

/** Model wiring for the `/` menu. Omit it on a surface with no model choice. */
export interface PromptOptionsModel {
  signedOutActions?: Partial<Record<'addApiKey' | 'useKimiLogin' | 'useLocalModel' | 'useInstalledAgent' | 'agentsSignIn', () => void>>;
  selection: ChatModelSelection;
  options: ChatModelOptions;
  onChange: (selection: ChatModelSelection) => void;
  /**
   * What the host will actually send while the selection is `auto` — a configured
   * default or a `project_evermind:<id>` pin. Shown as the model in use, because
   * "Auto" alone does not answer the question the user opened the menu to ask.
   */
  effective?: string;
  /**
   * Who is reading: which routing product funds their turns, and whether the gateway
   * would accept a pin from them at all. ONE object rather than a `canChoose` boolean
   * beside it, because the two answers are the same fact — a viewer who may not pin is
   * on the product, and must be told so by name instead of being shown an upstream id
   * next to a list they cannot use. Omitted ⇒ free + no choice (fail closed).
   */
  identity?: ModelIdentityContext;
  /**
   * The host's on-device model store (brain-embedded `createPageEngineSet().store`) —
   * the port through which the menu lists, downloads and removes page-engine models.
   * The menu never learns which host it is in; omit it where no page engine runs.
   */
  localStore?: LocalModelStore;
  /**
   * The viewer's entitlement is not known yet (the host's catalog has not loaded, or
   * could not be read). The menu then offers what needs no entitlement — on-device
   * models — and does NOT claim the plan forbids choosing: that sentence is shown only
   * once `identity.canChoose` is known to be false.
   */
  identityPending?: boolean;
  /**
   * PRD 51 D3: the person's failover preference (auto-select switch + ordered list for a
   * specific pick). Omit it where the host cannot persist the preference.
   */
  failover?: PromptOptionsFailover;
}

export interface ModelPaneProps {
  model: PromptOptionsModel;
  labels: PromptOptionsLabels;
  identity: ModelIdentityContext;
  inUse: { name: string; detail: string } | null;
  /** The mode a pick moves with it (`inferenceModeForModelPick`); omitted where no mode is shown. */
  inferenceMode?: PromptOptionsInferenceMode;
  /**
   * The viewer's account state (the Agents tab's `useViewerTier`). Given ⇒ the list is GROUPED (Builderforce · this device ·
   * your own logins · connected accounts · workspace) and filtered by what that state offers; absent ⇒ the flat list.
   */
  tier?: ViewerTier;
  /** Close the menu after a pick. */
  onPicked: () => void;
  /** A `failover_off` remedy opened the menu: focus and scroll to the failover control. */
  focusFailover?: boolean;
  /** The failover control took the focus (clears the request). */
  onFailoverFocused?: () => void;
}

type Filter = 'all' | ModelCategory;

export function ModelPane({ model, labels, identity, inUse, inferenceMode, tier, onPicked, focusFailover, onFailoverFocused }: ModelPaneProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const local = useLocalModels(model.localStore);
  const hasStore = !!model.localStore;

  // Signed out there is no Builderforce pool, so the shared builder offers no Auto row on either path.
  const signedIn = tier !== 'signedOut';
  const items = useMemo(
    () => buildModelItems(withReadyPageModels(model.options, local.rows), labels, identity, { signedIn }),
    [model.options, local.rows, labels, identity, signedIn],
  );
  // The store's rows render as their own list under the on-device chip, so they are
  // not repeated as ordinary rows there.
  const storeKeys = useMemo(() => new Set((local.rows ?? []).map((row) => `model:${row.ref}`)), [local.rows]);
  const categories = useMemo(
    () => MODEL_CATEGORIES.filter((category) => items.some((item) => item.category === category) || (category === 'local' && hasStore)),
    [items, hasStore],
  );
  const activeKey = activeModelKey(model.selection);
  const activeRef = model.selection.mode === 'model' ? model.selection.model : undefined;

  // The mode moves with the pick (brain-embedded's ONE rule), applied first so the next
  // turn already runs in it.
  const pick = (selection: ChatModelSelection) => {
    if (inferenceMode) {
      const mode = inferenceModeForModelPick(inferenceMode.value, selection, { undecided: !!inferenceMode.needsChoice });
      // A failed mode write leaves the mode as it was — the control still shows it.
      if (mode) void Promise.resolve(inferenceMode.onChange(mode)).catch(() => undefined);
    }
    model.onChange(selection);
    setQuery('');
    onPicked();
  };
  const pickLocal = (ref: string) => pick({ mode: 'model', model: ref });

  const renderItems = (rows: ModelItem[]) =>
    rows.map((item) => (
      <ModelOption key={item.key} item={item} active={item.key === activeKey} labels={labels} onPick={(picked) => pick(picked.selection)} />
    ));

  const localSection = (
    <LocalModelList state={local} labels={labels} {...(activeRef ? { activeRef } : {})} onSelect={pickLocal} />
  );

  const visible = filterModelItems(items, labels, query, filter);
  const listed = filter === 'local' ? visible.filter((item) => !storeKeys.has(item.key)) : visible;
  // A locked viewer may still pin an on-device model, so while one is pinned the Auto
  // row stays offered — the way back to automatic routing needs no entitlement either.
  const lockedLocal = items.filter((item) =>
    item.category === 'auto' ? model.selection.mode !== 'auto' : item.category === 'local' && !storeKeys.has(item.key));

  // The models the person may add to their failover list: a named cloud model, never an on-device ref.
  const failoverCandidates = useMemo(
    () => items.flatMap((item) => (item.selection.mode === 'model' && item.category !== 'local' ? [{ id: item.selection.model, label: item.label }] : [])),
    [items],
  );

  // With an account state the list is grouped, and what the state does not offer (the pool catalogue to a free viewer, every
  // account row to a signed-out one) is never listed. A viewer who may not search sees the whole short list instead.
  const searchable = identity.canChoose && tier !== 'signedOut';
  const groupedList = (rows: readonly ModelItem[]) => {
    const shown = new Set(rows.map((item) => item.key));
    const sections = groupModelItems(items, tier!)
      // While the entitlement is unknown the list must not claim the pool needs PRO.
      .map((section) => ({ ...section, items: section.items.filter((item) => shown.has(item.key)), poolPinsLocked: section.poolPinsLocked && !model.identityPending }))
      .filter((section) => section.items.length > 0 || section.poolPinsLocked);
    return <ModelGroupList sections={sections} activeKey={activeKey} labels={labels} onPick={(picked) => pick(picked.selection)} />;
  };

  if (tier) {
    return (
      <>
        {inUse && (
          <div className="bf-pmenu__info">
            <span className="bf-pmenu__lbl">
              {labels.modelInUse}
              <span className="bf-pmenu__desc">{inUse.name}</span>
            </span>
          </div>
        )}
        {tier === 'signedOut' && (
          <>
            <div className="bf-pmenu__info"><span className="bf-pmenu__desc">{labels.agentsSignedOutHint}</span></div>
            {items.length === 0 && model.signedOutActions && Object.entries(model.signedOutActions).map(([label, action]) => (
              <button key={label} type="button" className="bf-pmenu__item" onClick={action}>
                {labels[label as keyof NonNullable<PromptOptionsModel['signedOutActions']>]}
              </button>
            ))}
          </>
        )}
        {searchable ? (
          <>
            <input
              className="bf-pmenu__search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={labels.searchModels}
              aria-label={labels.searchModels}
            />
            <div className="bf-pmenu__filters" aria-label={labels.filterModels}>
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
            {groupedList(listed)}
            {filter === 'local' && localSection}
            {tier === 'paid' && model.failover && <FailoverControl failover={model.failover} {...(activeRef ? { pickedModel: activeRef } : {})} candidates={failoverCandidates} {...(focusFailover ? { focus: true } : {})} {...(onFailoverFocused ? { onFocused: onFailoverFocused } : {})} />}
          </>
        ) : (
          <>
            {groupedList(items.filter((item) => !storeKeys.has(item.key)))}
            {localSection}
          </>
        )}
      </>
    );
  }

  return (
    <>
      {inUse && (
        <div className="bf-pmenu__info">
          <span className="bf-pmenu__lbl">
            {labels.modelInUse}
            <span className="bf-pmenu__desc">{inUse.name}</span>
          </span>
        </div>
      )}
      {identity.canChoose ? (
        <>
          <input
            className="bf-pmenu__search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={labels.searchModels}
            aria-label={labels.searchModels}
          />
          <div className="bf-pmenu__filters" aria-label={labels.filterModels}>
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
          <div className="bf-pmenu__list" role="listbox" aria-label={labels.chooseModel}>
            {renderItems(listed)}
            {!listed.length && filter !== 'local' && <div className="bf-pmenu__empty">{labels.noModels}</div>}
          </div>
          {filter === 'local' && localSection}
          {model.failover && <FailoverControl failover={model.failover} {...(activeRef ? { pickedModel: activeRef } : {})} candidates={failoverCandidates} {...(focusFailover ? { focus: true } : {})} {...(onFailoverFocused ? { onFocused: onFailoverFocused } : {})} />}
        </>
      ) : (
        <>
          {!model.identityPending && (
            <div className="bf-pmenu__info">
              <span className="bf-pmenu__desc">{labels.modelLocked}</span>
            </div>
          )}
          {lockedLocal.length > 0 && (
            <div className="bf-pmenu__list" role="listbox" aria-label={labels.chooseModel}>
              {renderItems(lockedLocal)}
            </div>
          )}
          {localSection}
        </>
      )}
    </>
  );
}
