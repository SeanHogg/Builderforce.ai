import { useId } from 'react';
import { useTranslations } from 'next-intl';
import type { EnvironmentView, TopologyLayout } from '@seanhogg/builderforce-webcontainers-core/app/view';
import { NODE_H, NODE_W, topologyGeometry } from '@/lib/environments/topologyGeometry';
import { SERVICE_TONE, displayState } from '@/lib/environments/serviceDisplay';
import { StateDot } from './StateDot';
import styles from './environments.module.css';

/**
 * The services as start layers with their `dependsOn` edges and live state on each node. A failed or queued
 * node says why (its own error, or the dependency it waits on) in its accessible name; selecting a node opens
 * its logs. The same services are also a plain list of buttons below the graph, so the graph is never the only
 * way in: every node is reachable and operable from the keyboard either way.
 */
export function TopologyTab({ view, layout, selectedId, onSelect }: {
  view: EnvironmentView;
  layout: TopologyLayout | undefined;
  selectedId: string | null;
  onSelect: (serviceId: string) => void;
}) {
  const t = useTranslations('environments');
  // `useId` yields colons, which a `url(#…)` reference does not accept unescaped.
  const markerId = `arrow${useId().replace(/[^\w-]/g, '')}`;
  if (!layout) return <p className={styles.muted}>{t('topology.unavailable')}</p>;

  const geometry = topologyGeometry(layout);
  const byId = new Map(view.services.map((service) => [service.id, service]));
  const nameOf = (id: string): string => {
    const service = byId.get(id);
    if (!service) return id;
    const state = t(`state.${displayState(service)}`);
    const port = layout.nodes.find((node) => node.id === id)?.port;
    const base = port !== undefined ? t('topology.nodeLabelPort', { service: id, state, port }) : t('topology.nodeLabel', { service: id, state });
    if (service.lastError) return `${base}. ${service.lastError.message}`;
    return service.waitingOn.length > 0 ? `${base}. ${t('waitsFor', { services: service.waitingOn.join(', ') })}` : base;
  };
  const select = (id: string) => (event: { key: string; preventDefault(): void }) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(id);
  };

  return (
    <div>
      <div className={styles.topoScroll}>
        <svg
          className={styles.topoSvg}
          width={geometry.width}
          height={geometry.height}
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          role="group"
          aria-label={t('topology.graphLabel', { services: layout.nodes.length, layers: layout.layers.length })}
        >
          <defs>
            <marker id={markerId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0L8 4L0 8z" style={{ fill: 'var(--text-muted)' }} />
            </marker>
          </defs>
          {geometry.lanes.map(({ layer, x }) => (
            <text key={layer} className={styles.lane} x={x} y={16}>
              {layer === 0 ? t('topology.first') : t('topology.layer', { n: layer + 1 })}
            </text>
          ))}
          {geometry.edges.map(({ from, to, path }) => {
            const waiting = byId.get(to)?.waitingOn.includes(from) ?? false;
            return (
              <path key={`${from}>${to}`} className={`${styles.edge} ${waiting ? styles.edgeWait : ''}`} d={path} markerEnd={`url(#${markerId})`}>
                <title>{t(waiting ? 'topology.edgeWaiting' : 'topology.edge', { service: to, dependency: from })}</title>
              </path>
            );
          })}
          {layout.nodes.map(({ id, port }) => {
            const position = geometry.positions[id];
            const service = byId.get(id);
            if (!position || !service) return null;
            const state = displayState(service);
            const classes = [styles.node, state === 'failed' ? styles.nodeFailed : '', selectedId === id ? styles.nodeSelected : ''].join(' ').trim();
            return (
              <g
                key={id}
                className={classes}
                tabIndex={0}
                role="button"
                aria-label={nameOf(id)}
                aria-pressed={selectedId === id}
                onClick={() => onSelect(id)}
                onKeyDown={select(id)}
              >
                <rect x={position.x} y={position.y} width={NODE_W} height={NODE_H} rx={6} />
                <circle className={styles[`nodeDot_${SERVICE_TONE[state]}`]} cx={position.x + 14} cy={position.y + 18} r={4.5} />
                <text className={styles.nodeText} x={position.x + 26} y={position.y + 22}>{id}</text>
                <text className={styles.nodeSub} x={position.x + 14} y={position.y + 40}>
                  {t(`state.${state}`)}{port !== undefined ? ` · :${port}` : ''}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <p className={styles.muted}>{t('topology.hint')}</p>
      <ol className={styles.layers} aria-label={t('topology.listLabel')}>
        {layout.layers.map((ids, layer) => (
          <li key={layer}>
            <p className={styles.layerName}>{layer === 0 ? t('topology.first') : t('topology.layer', { n: layer + 1 })}</p>
            <ul className={styles.layerItems}>
              {ids.map((id) => {
                const service = byId.get(id);
                return (
                  <li key={id} className={styles.layerItem}>
                    <button type="button" className={styles.btn} aria-label={nameOf(id)} aria-pressed={selectedId === id} onClick={() => onSelect(id)}>
                      {service && <StateDot tone={SERVICE_TONE[displayState(service)]} />} {id}
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
