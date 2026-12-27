import { useTranslations } from 'next-intl';
import type { EnvironmentView, ServiceView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import { ENVIRONMENT_BUSY } from '@/lib/environments/environmentCommands';
import { groupInOrder } from '@builderforce/agent-tools/run-delta/contract';
import { groupOf, SERVICE_GROUPS, type ServiceAction } from '@/lib/environments/serviceDisplay';
import { ServiceCard } from './ServiceCard';
import styles from './environments.module.css';

/** The services, grouped as one-off tasks, databases, then services. Presentational. */
export function ServicesTab({ view, busy, onCommand, onOpenLogs, onFix }: {
  view: EnvironmentView;
  busy: ReadonlySet<string>;
  onCommand: (action: ServiceAction, serviceId: string) => void;
  onOpenLogs: (serviceId: string) => void;
  onFix?: (service: ServiceView) => void;
}) {
  const t = useTranslations('environments');
  return (
    <div>
      {groupInOrder(SERVICE_GROUPS, view.services, groupOf).map(({ group, items }) => (
        <section key={group} aria-label={t(`group.${group}`)}>
          <p className={styles.group}>{t(`group.${group}`)}</p>
          {items.map((service) => (
            <ServiceCard
              key={service.id}
              service={service}
              busy={busy.has(service.id) || busy.has(ENVIRONMENT_BUSY)}
              onCommand={onCommand}
              onOpenLogs={onOpenLogs}
              onFix={onFix}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
