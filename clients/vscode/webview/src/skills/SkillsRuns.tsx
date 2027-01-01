/** The Skills screen's runs: the live-run card (progress, approval gate, stop) and the history. */
import { callSkills } from './skillsBridge';
import type { RunRowView, SkillsState } from '../../../src/experience/skillsViewProtocol';
import { Btn, Check } from './skillsControls';
import { cap, fmt, type SkillsLabels } from './skillsModel';

export function LiveRun({ live, L }: { live: NonNullable<SkillsState['live']>; L: SkillsLabels }) {
  const approval = live.approval;
  return (
    <div className={`card live${approval ? ' attention' : ''}`}>
      <h3>{fmt(L, 'running', live.skillName)}</h3>
      <p className="muted">{live.currentStep ? fmt(L, 'stepOf', live.currentStep, live.totalSteps) : L.starting}</p>
      {live.totalSteps ? <progress max={live.totalSteps} value={live.currentStep ?? 0} /> : null}
      {approval ? (
        <div className="stack">
          <strong>{L.approvalTitle}</strong>
          <p>{approval.description}</p>
          <div className="row">
            <Btn label={L.approve!} onClick={() => callSkills({ type: 'approval.answer', runId: live.runId, idx: approval.idx, approved: true })} />
            <Btn label={L.deny!} tone="secondary" onClick={() => callSkills({ type: 'approval.answer', runId: live.runId, idx: approval.idx, approved: false })} />
          </div>
        </div>
      ) : null}
      <div className="row"><Btn label={L.stop!} tone="danger" onClick={() => callSkills({ type: 'run.stop' })} /></div>
    </div>
  );
}

export function PhoneToggle({ state, L }: { state: SkillsState; L: SkillsLabels }) {
  return (
    <div>
      <div className="row"><Check label={L.phoneApprovals} checked={state.phoneApprovals} disabled={!state.signedIn} onChange={(on) => callSkills({ type: 'phone.set', on })} /></div>
      {state.signedIn ? null : <p className="muted">{L.phoneApprovalsNeedSignIn}</p>}
    </div>
  );
}

function RunRow({ run, L }: { run: RunRowView; L: SkillsLabels }) {
  const trigger = run.trigger === 'routine' ? L.triggerRoutine : L.triggerManual;
  return (
    <details>
      <summary>
        {run.skillName + ' '}
        <span className={`badge ${run.status}`}>{L['status' + cap(run.status)] ?? run.status}</span>{' '}
        <span className="muted">{`${trigger} · ${new Date(run.startedAt).toLocaleString()}`}</span>
      </summary>
      {run.error ? <p className="muted">{run.error}</p> : null}
      <strong>{L.stepDetail}</strong>
      {run.steps.length ? run.steps.map((step) => (
        <div className="step" key={step.idx}>
          <span className="mono">{`#${step.idx + 1} `}</span>
          <span className={`badge ${step.outcome}`}>{L['outcome' + cap(step.outcome)] ?? step.outcome}</span>
          {step.detail ? <span className="muted">{` ${step.detail}`}</span> : null}
        </div>
      )) : <p className="muted">{L.noSteps}</p>}
    </details>
  );
}

export function RunHistory({ runs, L }: { runs: RunRowView[]; L: SkillsLabels }) {
  return (
    <>
      <h2>{L.history}</h2>
      {runs.length ? runs.map((run) => <RunRow key={run.id} run={run} L={L} />) : <p className="muted">{L.noRuns}</p>}
    </>
  );
}
