import { useEffect, useRef, useState } from 'react';
import { useErrorText } from '@/i18n/useErrorMessage';
import { nextAction, stepAt, type AgentFacts, type AgentStep, type NextAction } from '@/lib/sessionAgents/agentSteps';
import { reviewSessionRun, saveRunResult, startSessionAgent } from '@/lib/sessionAgents/sessionAgentHost';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { forgetStartFailure, startFailureOf } from '@/lib/sessionAgents/tabRuns';
import type { useAgentDuty } from './useAgentDuty';
import type { useAgentRunState } from './useAgentRunState';

/** What is on screen while the next thing to do is a step: saving is done from the form it saves. */
const bodyOf = (step: AgentStep): AgentStep => (step === 'save' ? 'describe' : step);

interface AgentPanelWork {
  sessionId: string;
  agentRef: string;
  app: SessionAppRuntime;
  duty: ReturnType<typeof useAgentDuty>;
  runFacts: ReturnType<typeof useAgentRunState>['facts'];
  onShow: () => void;
  onAnswer: () => void;
}

/** Where one agent's work stands in its panel: the step on screen, the one thing to do next, and doing it. */
export function useAgentPanelWork({ sessionId, agentRef, app, duty, runFacts, onShow, onAnswer }: AgentPanelWork) {
  const errorText = useErrorText();
  /** The step a person chose to look at; null follows the work. */
  const [picked, setPicked] = useState<AgentStep | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const instructions = useRef<HTMLTextAreaElement>(null);

  const facts: AgentFacts = {
    ...runFacts,
    hasInstructions: duty.duty.instructions.trim() !== '',
    saved: duty.state === 'saved',
    saving: duty.state === 'saving',
    savedAt: duty.stored?.updatedAt ?? null,
  };
  const shown = picked ?? bodyOf(stepAt(facts));
  const action: NextAction = reviewing ? 'checking' : nextAction(facts, shown);
  // "Describe" pressed from another step: the form is drawn first, then takes the focus.
  const focusForm = useRef(false);
  useEffect(() => {
    if (!focusForm.current) return;
    focusForm.current = false;
    instructions.current?.focus();
  }, [shown]);

  const start = async () => {
    // The run step stays on screen while it starts, and when it could not: it says why.
    setPicked('run');
    const appOpens = facts.app !== 'running';
    const started = await startSessionAgent(sessionId, agentRef, app);
    // A wait that was given up neither started nor failed: whoever gave it up is where they want to be.
    if (appOpens && (started || startFailureOf(sessionId, agentRef))) onShow();
    if (started) setPicked(null);
  };
  const save = async () => {
    if (!(await duty.save())) return;
    forgetStartFailure(sessionId, agentRef);
    setPicked(null);
  };
  const review = async () => {
    if (!facts.run) return;
    setReviewing(true);
    setReviewError(null);
    try {
      await reviewSessionRun(sessionId, facts.run.id);
    } catch (error) {
      // error-logging: the API client has reported the failed request; its reason is shown here.
      setReviewError(errorText(error));
    } finally {
      setReviewing(false);
    }
  };
  const describe = () => {
    focusForm.current = instructions.current === null;
    setPicked('describe');
    instructions.current?.focus();
  };
  const DO: Partial<Record<NextAction, () => unknown>> = {
    describe, addCriteria: describe,
    save,
    openApp: () => app.open(),
    ...(app.openNew && { makeApp: app.openNew }),
    startApp: start, run: start, runAgain: start,
    watch: () => setPicked('watch'),
    seeResult: () => setPicked('validate'),
    check: review, answer: onAnswer,
    saveResult: () => saveRunResult(sessionId, agentRef),
  };
  /** `act` undefined: there is nothing to press, and the button says what is going on. */
  return { facts, shown, action, act: DO[action], look: setPicked, instructions, reviewing, reviewError };
}
