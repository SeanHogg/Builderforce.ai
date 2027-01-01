/** The timeline over a recorded time: the moment shown, the next event, and what is known of that time (reading, nothing, failed, or only daily totals). */
import { useEffect, useRef, useState } from 'react';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { defaultFormatTime } from '../delta/history/formatters';
import { fillTemplate } from '../template';
import type { AgentWorldCopy } from './agentWorldTypes';
import { nextMoment, REPLAY_PERIODS, type RecordedRange, type RecordedReplay, type ReplayPeriod, type ReplayPeriodId } from './recordedReplay';

const browserDay = (at: number): string => new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' });
const browserMoment = (at: number): string => defaultFormatTime(new Date(at).toISOString());
/** A recorded day at the reader's own noon, so it reads as the same calendar day in every time zone. */
const noonOf = (day: string): number => Date.parse(day + 'T12:00:00');

/** The step a keyboard moves the moment by: a minute of a day, a few of a week. */
const SLIDER_STEPS = 1440;

export interface RecordedReplayBarProps {
    copy: AgentWorldCopy;
    source: RecordedReplay;
    period: ReplayPeriod;
    reading: RecordedRange;
    at: number;
    /** Hold at a moment. */
    onHold: (at: number) => void;
}

/** What is to be said of the reading: one sentence at a time, the most important one. */
function statusOf(copy: AgentWorldCopy, reading: RecordedRange): string | undefined {
    if (reading.failed) return copy.replayFailed;
    if (reading.loading) return copy.replayLoading;
    if (!reading.moments.length && !reading.totals.length) return copy.replayEmpty;
    return reading.partial ? copy.replayPartial : undefined;
}

/** Try again stays in its place, disabled, while the retry reads. Once that succeeds it goes, and the keyboard's place moves from it to the slider. */
function useRetryOffer(failed: boolean, loading: boolean) {
    const slider = useRef<HTMLInputElement>(null), retryButton = useRef<HTMLButtonElement>(null);
    const [kept, setKept] = useState(failed);
    useEffect(() => {
        if (failed) { setKept(true); return; }
        if (loading) return;
        const button = retryButton.current;
        if (button && button.ownerDocument.activeElement === button) slider.current?.focus();
        setKept(false);
    }, [failed, loading]);
    return { slider, retryButton, offered: failed || kept };
}

export function RecordedReplayBar({ copy, source, period, reading, at, onHold }: RecordedReplayBarProps) {
    const formatDay = source.formatDay ?? browserDay;
    const formatMoment = source.formatMoment ?? browserMoment;
    const { range } = period;
    const next = nextMoment(reading.moments, at);
    const status = statusOf(copy, reading);
    const { detailFrom, totals, failed, loading } = reading;
    const { slider, retryButton, offered } = useRetryOffer(failed, loading);
    const actions: IconBarItem[] = [
        { id: 'next', label: copy.replayNext, icon: 'chevron-right', disabled: next === undefined },
        ...(offered ? [{ id: 'retry', label: copy.replayRetry, icon: 'refresh', disabled: !failed, buttonRef: retryButton }] : []),
    ];
    const act: Readonly<Record<string, () => void>> = { next: () => { if (next !== undefined) onHold(next); }, retry: source.retry };
    return (
        <div className="aw-recorded" role="group" aria-label={copy.replayPeriod} data-testid="agent-world-recorded">
            <div className="aw-recorded__row">
                <time className="aw-recorded__at" dateTime={new Date(at).toISOString()} data-testid="agent-world-recorded-at">{formatMoment(at)}</time>
                <input ref={slider} className="aw-recorded__slider" type="range" aria-label={copy.replayTime} aria-valuetext={formatMoment(at)} min={range.from} max={range.to}
                    step={Math.max(1, Math.round((range.to - range.from) / SLIDER_STEPS))} value={at} onChange={event => onHold(Number(event.target.value))} />
                <IconBar mode="actions" label={copy.replayActions} items={actions} value={null} onPick={id => act[id]?.()} />
                <p className="aw-recorded__status" role="status" data-failed={reading.failed || undefined}>{status}</p>
            </div>
            {detailFrom === undefined ? null : <p className="aw-recorded__limit" data-testid="agent-world-recorded-limit">
                {detailFrom >= range.to ? copy.replayNoDetail : fillTemplate(copy.replayDetailFrom, { date: formatMoment(detailFrom) })}</p>}
            {totals.length ? <details className="aw-recorded__totals" open={detailFrom !== undefined && detailFrom >= range.to}>
                <summary>{copy.replayTotals}</summary>
                <ul>{totals.map(row => <li key={row.day + row.agentId + row.tool}>
                    {fillTemplate(copy.replayTotalRow, { day: formatDay(noonOf(row.day)), name: row.name, tool: row.tool, count: row.calls })}</li>)}</ul>
            </details> : null}
        </div>
    );
}

export interface ReplayPeriodPickerProps {
    copy: AgentWorldCopy;
    /** The choice that is selected, "a day" included while its date is still to be given. */
    value: ReplayPeriodId | null;
    /** The date field's value, and the last day it takes. */
    date: string;
    today: string;
    onPick: (id: ReplayPeriodId) => void;
    onDate: (date: string) => void;
}

/** The times to replay, beside Live and the commits. */
export function ReplayPeriodPicker({ copy, value, date, today, onPick, onDate }: ReplayPeriodPickerProps) {
    return (
        <div className="aw-srcpop__period">
            <IconBar mode="toggle" label={copy.replayPeriod} value={value} onPick={id => onPick(id as ReplayPeriodId)}
                items={REPLAY_PERIODS.map(({ id, label, icon }) => ({ id, label: copy[label] as string, icon }))} />
            {value === 'day' ? <label className="aw-srcpop__date">{copy.replayDate}
                <input type="date" value={date} max={today} data-testid="agent-world-replay-date" onChange={event => onDate(event.target.value)} /></label> : null}
        </div>
    );
}
