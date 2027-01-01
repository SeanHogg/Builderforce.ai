import { useEffect, useMemo, useState } from 'react';
import { post, request } from '../bridge/vscodeBridge';
import { makeT } from '../chat/chatLabels';
import { EvermindScreen } from '../screens/EvermindScreen';
import { SkillsScreen } from '../skills/SkillsScreen';
import type { KnowledgeSection } from '../../../src/panels/worldPlaceProtocol';
import { AccountPage } from './AccountPage';
import type { HostPageProps } from './useWorldPlaces';

const SECTIONS: readonly { id: KnowledgeSection; label: string; fallback: string }[] = [
  { id: 'evermind', label: 'world.models', fallback: 'BuilderForce Models' },
  { id: 'skills', label: 'world.procedures', fallback: 'Procedures' },
];

/** What the project's own models know, and the procedures taught on this machine: one place, two pages. */
export function KnowledgePlace({ init, place }: HostPageProps) {
  const t = makeT(init.labels);
  const asked = place.kind === 'knowledge' ? place.section : 'evermind';
  const [section, setSection] = useState<KnowledgeSection>(asked);
  // A command can ask for a page while the place is already open (a new `place` each time).
  useEffect(() => setSection(asked), [place, asked]);
  return (
    <div className="bf-world-page">
      <div className="bf-world-page__bar">
        <div className="ds-tabs bf-world-page__bar" role="group" aria-label={t('world.knowledge', 'Knowledge')}>
          {SECTIONS.map(({ id, label, fallback }) => (
            <button key={id} type="button" className="ds-tab" aria-pressed={section === id} onClick={() => setSection(id)}>{t(label, fallback)}</button>
          ))}
        </div>
        {section === 'evermind' && init.signedIn
          ? <button type="button" className="ds-btn sm" onClick={() => post('evermind.refresh')}>{t('world.refresh', 'Refresh')}</button> : null}
      </div>
      {section === 'skills' ? <SkillsScreen /> : <AccountPage init={init}><ProjectModels init={init} /></AccountPage>}
    </div>
  );
}

/** The shared model console, with its write controls open to whoever manages the workspace acted in now. */
function ProjectModels({ init }: Pick<HostPageProps, 'init'>) {
  const [canManage, setCanManage] = useState(false);
  const { tenantId } = init;
  useEffect(() => {
    let live = true;
    setCanManage(false);
    request<{ canManage: boolean }>('evermind.access')
      .then((access) => { if (live) setCanManage(access.canManage); })
      .catch((error) => console.warn('[agent world] the training rights could not be read', error));
    return () => { live = false; };
  }, [tenantId]);
  const scoped = useMemo(() => ({ ...init, canManage }), [init, canManage]);
  // Another workspace has other models: start over rather than keep the old selection.
  return <EvermindScreen key={tenantId} init={scoped} />;
}
