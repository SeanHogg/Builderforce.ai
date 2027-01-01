/**
 * PRD 51 D3 — "Auto-select another model on failover", the ONE control both surfaces mount
 * from the `/` menu's Agents tab. A switch (off by default) and, when a specific model is
 * picked, the person's ORDERED failover list: the models that may answer, in this order, if
 * the pick fails. Nothing answers on a model the person did not choose until they opt in.
 *
 * Pure view: the host owns the value (`FailoverSettings`, one per-user preference read by
 * the web chat and the editor alike) and its localized copy.
 */
import { useEffect, useRef } from 'react';
import { MAX_FAILOVER_MODELS, type FailoverSettings } from '@seanhogg/builderforce-brain-embedded';
import { nativeOptionStyle } from '../optionStyle';

export interface FailoverLabels {
  /** The switch's label. */
  autoSelect: string;
  /** What the switch does, in one line. */
  autoSelectHint: string;
  /** Heading of the ordered list. */
  listHeading: string;
  /** The list while it is empty. */
  listEmpty: string;
  /** The add-a-model control's accessible name / placeholder option. */
  addModel: string;
  /** Shown in place of the add control once the list holds {@link MAX_FAILOVER_MODELS} models. */
  listFull: string;
  accountOrder: string;
  cloudOrder: string;
  moveUp: string;
  moveDown: string;
  remove: string;
}

export const DEFAULT_FAILOVER_LABELS: FailoverLabels = {
  autoSelect: 'Auto-select another model on failover',
  autoSelectHint: 'If the model you picked fails, try another one of yours instead of stopping.',
  listHeading: 'Failover models, in order',
  listEmpty: 'No failover models yet - the turn stops if your pick fails.',
  addModel: 'Add a failover model',
  listFull: 'The failover list is full - remove a model to add another.',
  accountOrder: 'BYO accounts in order',
  cloudOrder: 'Use cloud order',
  moveUp: 'Move up',
  moveDown: 'Move down',
  remove: 'Remove',
};

/** One model the person may add to their list. */
export interface FailoverCandidate {
  id: string;
  label: string;
}

/** The control's wiring for a host; omit it where there is no failover choice. */
export interface PromptOptionsFailover {
  settings: FailoverSettings;
  onChange: (next: FailoverSettings) => void;
  labels?: Partial<FailoverLabels>;
  /** Why the last change could not be saved (the host reverted it); shown under the control until the next change. */
  error?: string | null;
}

export interface FailoverControlProps {
  failover: PromptOptionsFailover;
  /** The specifically picked model, when there is one (the list is offered only then). */
  pickedModel?: string;
  /** Every model the person could add. The picked one and the ones already listed are left out here. */
  candidates: readonly FailoverCandidate[];
  /** Take the keyboard focus (and scroll into view) once, when the host opened the menu to this control. */
  focus?: boolean;
  /** Called after `focus` was honoured, so the host stops asking. */
  onFocused?: () => void;
}

export function FailoverControl({ failover, pickedModel, candidates, focus, onFocused }: FailoverControlProps) {
  const switchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focus) return;
    const el = switchRef.current;
    el?.focus();
    el?.scrollIntoView?.({ block: 'nearest' });
    onFocused?.();
  }, [focus, onFocused]);
  const labels = { ...DEFAULT_FAILOVER_LABELS, ...failover.labels };
  const { settings, onChange } = failover;
  const list = settings.failoverModels;
  const set = (patch: Partial<FailoverSettings>) => onChange({ ...settings, ...patch });
  const labelOf = (id: string) => candidates.find((c) => c.id === id)?.label ?? id;
  const addable = candidates.filter((c) => c.id !== pickedModel && !list.includes(c.id));
  // The list is bounded (the stored preference keeps no more): stop offering adds at the limit and say why.
  const full = list.length >= MAX_FAILOVER_MODELS;
  return (
    <div className="bf-pmenu__failover">
      <label className="bf-pmenu__failoverSwitch">
        <input
          ref={switchRef}
          type="checkbox"
          role="switch"
          checked={settings.autoSelectOnFailover}
          onChange={(e) => set({ autoSelectOnFailover: e.target.checked })}
        />
        <span className="bf-pmenu__lbl">
          {labels.autoSelect}
          <span className="bf-pmenu__desc">{labels.autoSelectHint}</span>
        </span>
      </label>
      {pickedModel && (
        <div className="bf-pmenu__failoverList">
          <span className="bf-pmenu__desc">{labels.listHeading}</span>
          {list.length === 0 ? <span className="bf-pmenu__desc">{labels.listEmpty}</span> : (
            <ol className="bf-pmenu__failoverItems">
              {list.map((id, index) => (
                <li key={id} className="bf-pmenu__failoverItem">
                  <span className="bf-pmenu__optName">{labelOf(id)}</span>
                  <OrderButtons list={list} index={index} labels={labels} onChange={(failoverModels) => set({ failoverModels })} />
                  <button type="button" className="bf-pmenu__filter" aria-label={labels.remove} title={labels.remove} onClick={() => set({ failoverModels: list.filter((m) => m !== id) })}>{'×'}</button>
                </li>
              ))}
            </ol>
          )}
          {addable.length > 0 && (
            <select
              className="bf-pmenu__search"
              aria-label={labels.addModel}
              value=""
              disabled={full}
              onChange={(e) => { if (e.target.value && list.length < MAX_FAILOVER_MODELS) set({ failoverModels: [...list, e.target.value] }); }}
            >
              <option value="" style={nativeOptionStyle}>{labels.addModel}</option>
              {addable.map((c) => <option key={c.id} value={c.id} style={nativeOptionStyle}>{c.label}</option>)}
            </select>
          )}
          {full && <span className="bf-pmenu__desc" role="status">{labels.listFull}</span>}
        </div>
      )}
      {failover.error && <span className="bf-pmenu__desc" role="alert">{failover.error}</span>}
    </div>
  );
}

export function OrderButtons({ list, index, labels, onChange }: {
  list: string[]; index: number; labels: FailoverLabels; onChange: (next: string[]) => void;
}) {
  const move = (index: number, by: -1 | 1) => {
    const next = [...list];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to]!, next[index]!];
    onChange(next);
  };
  return (
    <>
      <button type="button" className="bf-pmenu__filter" disabled={index === 0} aria-label={labels.moveUp} title={labels.moveUp} onClick={() => move(index, -1)}>{'↑'}</button>
      <button type="button" className="bf-pmenu__filter" disabled={index === list.length - 1} aria-label={labels.moveDown} title={labels.moveDown} onClick={() => move(index, 1)}>{'↓'}</button>
    </>
  );
}
