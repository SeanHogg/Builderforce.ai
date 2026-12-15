/** The three-step coach (mockup 628, 3143-3166): shows once per person, and again from the rail's ?. */
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@builderforce/design-system/react';
import { fillTemplate } from '../template';
import type { AgentWorldCopy } from './agentWorldTypes';

export const COACH_STEPS: readonly { icon: IconName; titleKey: keyof AgentWorldCopy; textKey: keyof AgentWorldCopy }[] = [
    { icon: 'rotate', titleKey: 'coachStep1Title', textKey: 'coachStep1' },
    { icon: 'zoom-in', titleKey: 'coachStep2Title', textKey: 'coachStep2' },
    { icon: 'cursor', titleKey: 'coachStep3Title', textKey: 'coachStep3' },
];

export function WorldCoach({ copy, onClose }: { copy: AgentWorldCopy; onClose: () => void }) {
    const [step, setStep] = useState(0);
    const next = useRef<HTMLButtonElement>(null);
    useEffect(() => { next.current?.focus({ preventScroll: true }); }, [step]);
    const last = step === COACH_STEPS.length - 1;
    return (
        <div className="aw-coach" data-testid="agent-world-coach" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
            <div className="ds-card aw-coach__card" role="dialog" aria-modal="true" aria-label={copy.coachTitle}>
                <h4>{copy.coachTitle}</h4>
                <ol className="aw-coach__steps">{COACH_STEPS.map((s, i) => (
                    <li key={s.titleKey} aria-current={i === step ? 'step' : undefined}>
                        <Icon name={s.icon} size={18} /><b>{copy[s.titleKey]}</b><p>{copy[s.textKey]}</p>
                    </li>
                ))}</ol>
                <div className="aw-coach__actions">
                    <span className="muted">{fillTemplate(copy.coachProgress, { n: step + 1, total: COACH_STEPS.length })}</span>
                    <span className="aw-spacer" />
                    <button type="button" className="ds-btn sm" onClick={onClose}>{copy.coachSkip}</button>
                    <button ref={next} type="button" className="ds-btn sm primary" data-testid="agent-world-coach-next" onClick={() => (last ? onClose() : setStep(step + 1))}>
                        {last ? copy.coachDone : copy.coachNext}
                    </button>
                </div>
            </div>
        </div>
    );
}
