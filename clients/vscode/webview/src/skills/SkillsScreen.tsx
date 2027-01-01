/**
 * SkillsScreen — the Procedures page of the World's Knowledge place (teach once, run, schedule,
 * history), with the shared stylesheet (`index.css`, scoped under `.bf-skills`) and the shared
 * bridge (`skillsBridge.ts`). The host (`SkillsController`) owns all the logic and sends a
 * `state` frame with the localized labels; this screen only draws it and sends the person's
 * choices back. No string here is its own.
 */
import { useEffect, useState } from 'react';
import { callSkills, listenToSkills } from './skillsBridge';
import type { SkillsState } from '../../../src/experience/skillsViewProtocol';
import { Btn } from './skillsControls';
import { fmt, type SkillsLabels } from './skillsModel';
import { LiveRun, PhoneToggle, RunHistory } from './SkillsRuns';
import { SkillsSection } from './SkillsSection';
import { TeachSection } from './TeachSection';

interface Frame { state: SkillsState; labels: SkillsLabels }

export function SkillsScreen() {
  const [frame, setFrame] = useState<Frame | null>(null);
  const [program, setProgram] = useState<string | null>(null);

  useEffect(() => listenToSkills((next) => {
    if (next.type === 'state') setFrame({ state: next.state, labels: next.labels });
    else if (next.type === 'program.picked') setProgram(next.program);
    else setFrame((now) => (
      now?.state.recording ? { ...now, state: { ...now.state, recording: { ...now.state.recording, count: next.count } } } : now
    ));
  }), []);

  if (!frame) return <div className="bf-scroll-screen bf-skills" />;
  const { state, labels: L } = frame;
  return (
    <div className="bf-scroll-screen bf-skills">
      {state.error ? <div className="error" role="alert">{fmt(L, 'errorPrefix', state.error)}</div> : null}
      {!state.supported ? (
        <div className="card"><h3>{L.unsupportedTitle}</h3><p className="muted">{L.unsupportedBody}</p></div>
      ) : !state.enabled ? (
        <div className="card">
          <h3>{L.disabledTitle}</h3><p className="muted">{L.disabledBody}</p>
          <div className="row"><Btn label={L.turnOn!} onClick={() => callSkills({ type: 'enable' })} /></div>
        </div>
      ) : (
        <>
          {state.live ? <LiveRun live={state.live} L={L} /> : null}
          <TeachSection state={state} program={program} L={L} />
          <SkillsSection state={state} L={L} />
          <PhoneToggle state={state} L={L} />
          <RunHistory runs={state.runs} L={L} />
        </>
      )}
    </div>
  );
}
