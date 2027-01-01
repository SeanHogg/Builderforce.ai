/**
 * Teach: pick a program, record, then review what was recorded (rename, remove steps, pin
 * values, toggle approval gates, name parameters) and compile.
 */
import { useState } from 'react';
import { callSkills } from './skillsBridge';
import type { ReviewView, SkillsState } from '../../../src/experience/skillsViewProtocol';
import { Btn, Check, TextField } from './skillsControls';
import { fmt, reviewDraft, reviewEdits, stepText, type ReviewDraft, type SkillsLabels } from './skillsModel';

function Review({ review, L }: { review: ReviewView; L: SkillsLabels }) {
  // Keyed by episode by the caller: a new recording starts a fresh draft, repeated state frames for the same one keep it.
  const [current, setDraft] = useState<ReviewDraft>(() => reviewDraft(review));
  const update = (patch: Partial<ReviewDraft>) => setDraft({ ...current, ...patch });
  return (
    <div className="card">
      <h3>{L.review}</h3>
      <p className="muted mono">{review.program}</p>
      <TextField label={L.skillName!} value={current.name} onChange={(name) => update({ name })} />
      {review.steps.map((step) => {
        const kept = !current.removed[step.id];
        const pinnable = step.isValue && !step.secret;
        return (
          <div className="step stack" key={step.id}>
            <Check label={stepText(L, step)} checked={kept} onChange={(on) => update({ removed: { ...current.removed, [step.id]: !on } })} />
            {kept && step.isValue && !(pinnable && current.fixed[step.id]) ? (
              <div className="stack">
                <TextField label={L.paramName!} value={current.paramNames[step.id] ?? step.paramName}
                  onChange={(value) => update({ paramNames: { ...current.paramNames, [step.id]: value } })} />
                {step.secret ? <p className="muted">{L.secretValue}</p> : null}
              </div>
            ) : null}
            {kept && pinnable ? <Check label={L.pinValue} checked={!!current.fixed[step.id]} onChange={(on) => update({ fixed: { ...current.fixed, [step.id]: on } })} /> : null}
            {kept ? <Check label={L.askBefore} checked={!!current.approvals[step.id]} onChange={(on) => update({ approvals: { ...current.approvals, [step.id]: on } })} /> : null}
          </div>
        );
      })}
      <div className="row">
        <Btn label={L.compile!} onClick={() => callSkills({ type: 'review.compile', episodeId: review.episodeId, edits: reviewEdits(current, review) })} />
        <Btn label={L.discard!} tone="secondary" onClick={() => callSkills({ type: 'review.discard', episodeId: review.episodeId })} />
      </div>
    </div>
  );
}

export function TeachSection({ state, program, L }: { state: SkillsState; program: string | null; L: SkillsLabels }) {
  const recording = state.recording;
  return (
    <>
      <h2>{L.teach}</h2>
      {state.review ? <Review key={state.review.episodeId} review={state.review} L={L} />
        : recording ? (
          <div className="card">
            <p>{fmt(L, 'recordingSteps', recording.count)}</p>
            <div className="row"><Btn label={L.stopRecording!} onClick={() => callSkills({ type: 'record.stop' })} /></div>
          </div>
        ) : (
          <div className="card">
            <div className="row">
              <span className="grow mono">{program ?? L.noProgram}</span>
              <Btn label={L.chooseProgram!} tone="secondary" onClick={() => callSkills({ type: 'program.pick' })} />
            </div>
            <div className="row"><Btn label={L.record!} onClick={() => callSkills({ type: 'record.start' })} disabled={!program || !!state.live} /></div>
          </div>
        )}
    </>
  );
}
