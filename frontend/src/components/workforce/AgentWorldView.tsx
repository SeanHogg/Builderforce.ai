/**
 * The Agent World in React — a thin host over `@builderforce/agent-world`'s framework-free view (`mountAgentWorld`),
 * the same view the VS Code launcher shows. It owns nothing of the world: it mounts the view on a launched workforce
 * (`lib/workforce/browserWorkforces`), hands it this locale's words (`agentWorld`, every key of `WorldLabels`) and
 * the person's decisions back to the workforce, and unmounts it.
 *
 * Approvals are the person's alone: this is where they are made, never by an agent's tool.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { adoptWorldStyles, createWorldStore, mountAgentWorld, type WorldLabels } from '@builderforce/agent-world';
import type { LaunchedWorkforce } from '@/lib/workforce/browserWorkforces';
import styles from './AgentWorldView.module.css';

/** Constructed sheets are adopted once per document; the view's CSS reads the app's theme through `--bf-*`. */
const styled = new WeakSet<Document>();

export function AgentWorldView({ launched }: { launched: LaunchedWorkforce }) {
  const t = useTranslations();
  const locale = useLocale();
  const labels = useMemo(() => t.raw('agentWorld') as WorldLabels, [t]);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    if (!styled.has(parent.ownerDocument) && adoptWorldStyles(parent.ownerDocument)) styled.add(parent.ownerDocument);
    const { workforce, org, grants } = launched;
    // Scoped to this workforce and launch: an event stamped with another workforce or session changes nothing.
    const store = createWorldStore(workforce.events, org, workforce.scope);
    const world = mountAgentWorld(parent, {
      store,
      labels,
      locale,
      // AVR-16: the review panel lists what the workforce asks for; the agents start only after Accept.
      ...(grants ? { grantReview: grants } : {}),
      actions: {
        approve: (id, approved) => void workforce.resolveApproval(id, approved),
        assign: (agentId, task) => void workforce.assign(agentId, task, 'person'),
        kickoff: () => void workforce.kickoff(),
      },
    });
    return () => {
      world.destroy();
      store.close();
    };
  }, [launched, labels, locale]);

  return <div ref={host} className={styles.world} />;
}
