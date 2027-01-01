/**
 * The skill cards and their forms. Run asks for the parameters (secrets in password inputs,
 * with "Remember on this computer"); Schedule sets a routine, every N minutes or daily at a time.
 */
import { useState } from 'react';
import { callSkills } from './skillsBridge';
import type { SkillCardView, SkillsState } from '../../../src/experience/skillsViewProtocol';
import { Btn, Check, TextField } from './skillsControls';
import {
  fmt, isRemembered, routineOf, runRequest, runValue, scheduleDraft, scheduleText, valKey, withoutSecrets,
  type RunDraft, type ScheduleDraft, type SkillsLabels,
} from './skillsModel';

function RunForm({ skill, L, busy, draft, setDraft, close }: {
  skill: SkillCardView; L: SkillsLabels; busy: boolean; draft: RunDraft; setDraft: (draft: RunDraft) => void; close: () => void;
}) {
  return (
    <div className="stack">
      {skill.params.map((param) => {
        const key = valKey(skill.id, param.name);
        return (
          <div className="stack" key={param.name}>
            <TextField label={param.label || param.name} type={param.secret ? 'password' : 'text'}
              value={runValue(draft, skill.id, param)} placeholder={param.secret && param.kept ? L.secretKept : ''}
              onChange={(value) => setDraft({ ...draft, vals: { ...draft.vals, [key]: value } })} />
            {param.secret ? <Check label={L.rememberSecret} checked={isRemembered(draft, skill.id, param)}
              onChange={(on) => setDraft({ ...draft, remember: { ...draft.remember, [key]: on } })} /> : null}
          </div>
        );
      })}
      <div className="row">
        <Btn label={L.startRun!} disabled={busy} onClick={() => {
          callSkills({ type: 'run.start', ...runRequest(draft, skill) });
          setDraft(withoutSecrets(draft, skill));
          close();
        }} />
        <Btn label={L.cancel!} tone="secondary" onClick={close} />
      </div>
    </div>
  );
}

function ScheduleForm({ skill, L, close }: { skill: SkillCardView; L: SkillsLabels; close: () => void }) {
  const [draft, setDraft] = useState<ScheduleDraft>(() => scheduleDraft(skill));
  const set = (patch: Partial<ScheduleDraft>) => setDraft({ ...draft, ...patch });
  const plain = skill.params.filter((param) => !param.secret);
  return (
    <div className="stack">
      <label><input type="radio" name={`kind-${skill.id}`} checked={draft.kind === 'minutes'} onChange={() => set({ kind: 'minutes' })} />{L.everyMinutes}</label>
      {draft.kind === 'minutes' ? (
        <div className="row">
          <input type="number" min={1} value={draft.minutes} onChange={(e) => set({ minutes: parseInt(e.target.value, 10) || 1 })} />{L.minutes}
        </div>
      ) : null}
      <label><input type="radio" name={`kind-${skill.id}`} checked={draft.kind === 'day'} onChange={() => set({ kind: 'day' })} />{L.dailyAt}</label>
      {draft.kind === 'day' ? <input type="time" value={draft.time} onChange={(e) => set({ time: e.target.value })} /> : null}
      {plain.map((param) => (
        <TextField key={param.name} label={param.label || param.name}
          value={draft.values[param.name] !== undefined ? draft.values[param.name]! : (param.default ?? '')}
          onChange={(value) => set({ values: { ...draft.values, [param.name]: value } })} />
      ))}
      <Check label={L.enabled} checked={draft.enabled} onChange={(enabled) => set({ enabled })} />
      <div className="row">
        <Btn label={L.save!} onClick={() => { callSkills({ type: 'skill.schedule', skillId: skill.id, routine: routineOf(draft, skill) }); close(); }} />
        {skill.routine ? <Btn label={L.removeRoutine!} tone="secondary" onClick={() => { callSkills({ type: 'skill.schedule', skillId: skill.id, routine: null }); close(); }} /> : null}
        <Btn label={L.cancel!} tone="secondary" onClick={close} />
      </div>
    </div>
  );
}

function SkillCard({ skill, L, busy }: { skill: SkillCardView; L: SkillsLabels; busy: boolean }) {
  const [form, setForm] = useState<'run' | 'schedule' | null>(null);
  const [runDraft, setRunDraft] = useState<RunDraft>({ vals: {}, remember: {} });
  const routine = skill.routine
    ? `${L.routine}: ${scheduleText(L, skill.routine.schedule)}${skill.routine.enabled ? '' : ` ${L.routineOff}`}`
    : null;
  const toggle = (next: 'run' | 'schedule') => setForm(form === next ? null : next);
  return (
    <div className="card">
      <h3>{skill.name}</h3>
      <p className="muted">{`${fmt(L, 'stepsCount', skill.stepCount)} · ${skill.program}`}</p>
      {routine ? <p>{routine}</p> : null}
      <div className="row">
        <Btn label={L.run!} disabled={busy} onClick={() => toggle('run')} />
        <Btn label={L.schedule!} tone="secondary" onClick={() => toggle('schedule')} />
        <Btn label={L.delete!} tone="danger" onClick={() => callSkills({ type: 'skill.delete', skillId: skill.id })} />
      </div>
      {form === 'run' ? <RunForm skill={skill} L={L} busy={busy} draft={runDraft} setDraft={setRunDraft} close={() => setForm(null)} /> : null}
      {form === 'schedule' ? <ScheduleForm skill={skill} L={L} close={() => setForm(null)} /> : null}
    </div>
  );
}

export function SkillsSection({ state, L }: { state: SkillsState; L: SkillsLabels }) {
  return (
    <>
      <h2>{L.skills}</h2>
      {state.skills.length
        ? state.skills.map((skill) => <SkillCard key={skill.id} skill={skill} L={L} busy={!!state.live} />)
        : <p className="muted">{L.noSkills}</p>}
    </>
  );
}
