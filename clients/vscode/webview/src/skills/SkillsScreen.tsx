/**
 * SkillsScreen — the VS Code sidebar's Skills view (teach once, run, schedule, history), drawn
 * by the ONE bundled webview like every other screen: the shared shell, the shared stylesheet
 * (`index.css`, scoped under `.bf-skills`), the shared bridge. The host (`SkillsController`)
 * owns all the logic and sends a `state` frame with the localized labels; this screen only draws
 * it and posts the person's choices back. No string here is its own.
 */
import { useEffect, useState } from 'react';
import { onHostMessage, post } from '../bridge/vscodeBridge';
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

  useEffect(() => {
    const off = [
      onHostMessage<Frame>('state', ({ state, labels }) => setFrame({ state, labels })),
      onHostMessage<{ count: number }>('recording.count', ({ count }) => setFrame((now) => (
        now?.state.recording ? { ...now, state: { ...now.state, recording: { ...now.state.recording, count } } } : now
      ))),
      onHostMessage<{ program: string }>('program.picked', (picked) => setProgram(picked.program)),
    ];
    // Subscribed: only now may the host send state (the `ready` the bundle posts at load comes earlier).
    post('skills.mounted');
    return () => off.forEach((unsubscribe) => unsubscribe());
  }, []);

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
          <div className="row"><Btn label={L.turnOn!} onClick={() => post('enable')} /></div>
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
