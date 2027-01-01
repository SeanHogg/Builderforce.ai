import { useRef, useState } from 'react';
import type { AskCard, AskDecision } from '@builderforce/agent-world/stage';
import type { WorldActivity } from './worldActivity';
import { agentSwatch } from './agentColours';
import { fillTemplate } from '../template';
import '../stage/world/worldOverlays.css';

/**
 * How an ask draws (mockup M:193-228): `full` is the card you answer on (the overlay, the panel); `compact` is the world's
 * two-line card above the waiting agent; `pill` is the one-word "? Needs you" / "! Approve?" (other views, phones, every
 * ask after an agent's first). Compact and pill expand to the full card on click (`focusAsk`). Tone by kind: a question is
 * a warning, an approval a danger; the world's cards pulse (not under reduced motion).
 */
export type AskVariant = 'full' | 'compact' | 'pill';

/** The asking agent's name, whether it works in a chat, and its colour swatch (`--c`), for the card's header. */
function asker(card: AskCard, activity: WorldActivity) {
    const agent = activity.agents.find(a => a.id === card.agentId);
    return { name: agent?.name ?? agent?.role ?? card.agentId, inChat: !!agent?.chatId, swatch: agentSwatch(agent ?? card.agentId) };
}

export function WorldAskCard({ card, activity, variant }: { card: AskCard; activity: WorldActivity; variant?: AskVariant }) {
    const [answer, setAnswer] = useState('');
    const [status, setStatus] = useState<'ready' | 'sending' | 'failed'>('ready');
    const sending = useRef(false);
    const { copy } = activity;
    const free = card.kind !== 'approval' && card.options.length === 0;
    const verb = card.kind === 'approval' ? copy.askVerbApproval : copy.askVerbQuestion;
    const shape = variant ?? (card.form === 'pill' ? 'pill' : 'full');
    const submit = async (decision: AskDecision) => {
        if (!activity.onAnswer || sending.current || (free && !answer.trim())) return;
        sending.current = true;
        setStatus('sending');
        try {
            await activity.onAnswer(free ? { ...decision, answer: answer.trim() } : decision);
            setStatus('ready');
        } catch {
            // error-logging: the failure is shown on the card (role=alert below) and the person can answer again
            setStatus('failed');
        } finally {
            sending.current = false;
        }
    };
    if (shape === 'pill') {
        // The name starts with what the pill shows (label in name), then says what is asked.
        const pill = card.kind === 'approval' ? copy.askPillApproval : copy.askPillQuestion;
        return <button className="aw-askpill" type="button" data-tone={card.kind} aria-label={`${pill} ${card.question}`} onClick={() => activity.focusAsk(card.id)}>{pill}</button>;
    }
    const who = asker(card, activity);
    if (shape === 'compact') return <button className="aw-askcard" type="button" data-tone={card.kind} style={who.swatch} data-ask={card.id}
        aria-label={fillTemplate(copy.askCompactLabel, { name: who.name, verb, question: card.question })} onClick={() => activity.focusAsk(card.id)}>
        <span className="aw-askcard__hd"><i aria-hidden="true" /><b>{who.name}</b> {verb}<span className="aw-askcard__go">{copy.answer}</span></span>
        <span className="aw-askcard__q">{card.question}</span>
    </button>;
    return <article className="aw-ask ds-card" data-ask={card.id} data-presentation={card.presentation} data-tone={card.kind} aria-label={card.question} style={who.swatch}>
        <div className="aw-ask__hd"><i aria-hidden="true" /><b>{who.name}</b><span className="aw-muted">{verb}</span></div>
        {card.presentation === 'agent'
            ? <button type="button" className="aw-btn" onClick={() => activity.focusAsk(card.id)}>{card.question}</button>
            : <strong>{card.question}</strong>}
        {card.tool && <small>{card.tool}</small>}
        {free && activity.onAnswer && <input aria-label={copy.answer} value={answer} onChange={e => setAnswer(e.target.value)} />}
        {activity.onAnswer && <div className="aw-ask__actions">{card.actions.map(action =>
            <button type="button" className="aw-btn" key={action.id} disabled={status === 'sending' || (free && !answer.trim())}
                onClick={() => void submit(action.decision)}>{action.option ?? copy[action.verb]}</button>)}</div>}
        {status === 'failed' && <p role="alert">{copy.answerFailed}</p>}
        {/* An agent working in a chat can be answered there too (mockup M:765, M:3931): the link opens it in the panel. */}
        {who.inChat && <button type="button" className="aw-ask__chat" onClick={() => activity.selectAgent(card.agentId)}>{copy.askInChat}</button>}
    </article>;
}
