import { useRef, useState } from 'react';
import type { AskCard, AskDecision } from '@builderforce/agent-world/stage';
import type { WorldActivity } from './worldActivity';

export function WorldAskCard({ card, activity }: { card: AskCard; activity: WorldActivity }) {
    const [answer, setAnswer] = useState('');
    const [status, setStatus] = useState<'ready' | 'sending' | 'failed'>('ready');
    const sending = useRef(false);
    const free = card.kind !== 'approval' && card.options.length === 0;
    const submit = async (decision: AskDecision) => {
        if (!activity.onAnswer || sending.current || (free && !answer.trim())) return;
        sending.current = true;
        setStatus('sending');
        try {
            await activity.onAnswer(free ? { ...decision, answer: answer.trim() } : decision);
            setStatus('ready');
        } catch {
            setStatus('failed');
        } finally {
            sending.current = false;
        }
    };
    if (card.form === 'pill') return <button className="aw-btn" type="button" onClick={() => activity.focusAsk(card.id)}>{card.question}</button>;
    return <article className="aw-ask ds-card" data-ask={card.id} data-presentation={card.presentation} aria-label={card.question}>
        {card.presentation === 'agent'
            ? <button type="button" className="aw-btn" onClick={() => activity.focusAsk(card.id)}>{card.question}</button>
            : <strong>{card.question}</strong>}
        {card.tool && <small>{card.tool}</small>}
        {free && activity.onAnswer && <input aria-label={activity.copy.answer} value={answer} onChange={e => setAnswer(e.target.value)} />}
        {activity.onAnswer && <div className="aw-ask__actions">{card.actions.map(action =>
            <button type="button" className="aw-btn" key={action.id} disabled={status === 'sending' || (free && !answer.trim())}
                onClick={() => void submit(action.decision)}>{action.option ?? activity.copy[action.verb]}</button>)}</div>}
        {status === 'failed' && <p role="alert">{activity.copy.answerFailed}</p>}
    </article>;
}
