import { post, type InitData } from '../bridge/vscodeBridge';
import { Project360Screen } from '../screens/Project360Screen';
import { AGENT_WORLD_LIBRARY } from '../../../src/panels/agentWorldFrames';
import { WorldSections } from './WorldSections';

/** Insights: today's spend and the audits, then the selected project itself, or the way to choose one. */
export function InsightsPlace({ init, project }: { init: InitData; project?: { id: number; name: string } }) {
  const { labels } = init;
  return (
    <div className="bf-world-page">
      <WorldSections group="health" labels={labels} />
      {project ? <Project360Screen init={{ ...init, project }} /> : <>
        <p className="aw-empty">{labels['world.noProject'] ?? 'Choose a project to see its health here.'}</p>
        <button type="button" className="ds-btn" onClick={() => post(AGENT_WORLD_LIBRARY, { action: 'open' })}>{labels['world.projectPicker'] ?? 'Select or create a project…'}</button>
      </>}
    </div>
  );
}
