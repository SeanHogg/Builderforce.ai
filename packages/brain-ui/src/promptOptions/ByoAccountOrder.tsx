import { byoVendorLabel } from '@seanhogg/builderforce-brain-embedded';
import { DEFAULT_FAILOVER_LABELS, OrderButtons, type PromptOptionsFailover } from './FailoverControl';

/** A saved list is an allow-list. Newly connected vendors stay unchecked until explicitly added. */
export function ByoAccountOrder({ vendors, failover }: { vendors: string[]; failover: PromptOptionsFailover }) {
  const labels = { ...DEFAULT_FAILOVER_LABELS, ...failover.labels };
  const saved = failover.settings.byoVendors ?? [];
  const list = saved.length ? saved : vendors;
  const set = (byoVendors: string[]) => failover.onChange({ ...failover.settings, byoVendors });
  return (
    <fieldset className="bf-pmenu__failover">
      <legend>{labels.accountOrder}</legend>
      <ol className="bf-pmenu__failoverItems">
        {[...new Set([...list, ...vendors])].map((id, index) => {
          const enabled = index < list.length;
          return (
            <li key={id} className="bf-pmenu__failoverItem">
              <label className="bf-pmenu__optName">
                <input type="checkbox" checked={enabled} disabled={enabled && list.length === 1}
                  onChange={() => set(enabled ? list.filter((v) => v !== id) : [...list, id])} />
                {byoVendorLabel(id)}
              </label>
              {enabled && <OrderButtons list={list} index={index} labels={labels} onChange={set} />}
            </li>
          );
        })}
      </ol>
      <button type="button" className="bf-pmenu__filter" disabled={!saved.length} onClick={() => set([])}>{labels.cloudOrder}</button>
    </fieldset>
  );
}
