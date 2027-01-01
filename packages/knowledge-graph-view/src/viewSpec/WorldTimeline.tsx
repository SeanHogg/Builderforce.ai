/** The world's timeline (mockup 634-647, drawLanes, syncSource, frame): play, speed, the replay source (live, a recorded time, commits), per-agent lanes, the clock and the workforce budget. */
import { IconBar } from '@builderforce/design-system/react';
import { useState, type ReactNode } from 'react';
import type { AgentIdentity } from '@builderforce/agent-world/stage';
import type { AgentWorldCopy, WorldBudget } from './agentWorldTypes';
import { fillTemplate } from '../template';
import { RecordedReplayBar } from './RecordedReplayBar';
import { REPLAY_PERIODS } from './recordedReplay';
import { budgetShare, mmss } from './timelineLanes';
import { TimelinePlot } from './TimelinePlot';
import { TimelineSource } from './TimelineSource';
import { useTimelinePlayback, type TimelinePlaybackInput } from './useTimelinePlayback';
import './worldTimeline.css';

export { timelineModel, type TimelineWait } from './timelineLanes';

const money = (n: number) => '$' + n.toFixed(2);

export interface WorldTimelineProps extends TimelinePlaybackInput {
    copy: AgentWorldCopy;
    /** Who the lanes' agents are: a lane wears its agent's colour. */
    agents?: readonly AgentIdentity[] | undefined;
    openChanges?: () => void;
    historyMessage?: string | undefined;
    branch?: string | undefined;
    budget?: WorldBudget | undefined;
    /** Why no recorded time can be replayed, where it would be picked. */
    recordedAbsent?: ReactNode;
}

function TimelineBudget({ copy, budget, live, testId = 'agent-world-budget' }: { copy: AgentWorldCopy; budget: WorldBudget; live: boolean; testId?: string }) {
    const share = budgetShare(budget);
    return <span className="aw-budget" title={copy.budget} data-testid={testId} data-over={share.over}><span className="lbl2">{copy.budget}</span>
        <span className="bar" role="meter" aria-label={copy.budget} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share.percent)}><i style={{ width: share.percent + '%' }} /></span>
        <span className="mono">{fillTemplate(copy.budgetOf, { spent: money(budget.spent), cap: money(budget.cap), period: budget.period === 'day' ? copy.budgetToday : copy.budgetMonth })}{live ? '' : ' · ' + copy.live}</span>
    </span>;
}

export function WorldTimeline(props: WorldTimelineProps) {
    const { copy, value, onChange, commits, historyMessage, openChanges, branch, budget, onScrub, recorded, recordedAbsent } = props;
    const playback = useTimelinePlayback(props);
    const { period, reading, model, scrubAt, speed, playing, canPlay } = playback;
    // The first commit picked while comparing; the second pick completes the range.
    const [anchor, setAnchor] = useState<string>();
    const selected = (sha: string) => value.commit === sha || value.from === sha || value.to === sha || anchor === sha;
    // From a replay a diamond only selects; from live it starts the replay.
    const replayCommit = (sha: string) => onChange(value.mode === 'range' ? { mode: 'range', from: value.from || sha, to: sha } : { mode: 'commit', commit: sha });
    const periodText = period && copy[REPLAY_PERIODS.find(({ id }) => id === period.id)!.label] as string | undefined;
    const playLabel = playing ? copy.stop : copy.run;
    return (
        <footer className="aw-timeline" data-testid="agent-world-timeline" aria-label={periodText ?? copy.live}>
            {period && recorded && reading ? <RecordedReplayBar copy={copy} source={recorded} period={period} reading={reading} at={scrubAt ?? period.range.from} onHold={playback.holdAt} /> : null}
            <IconBar mode="actions" label={copy.playbackControls} value={null} items={[
                { id: 'play', label: playLabel, name: playLabel, icon: playing ? 'pause' : 'play', disabled: !canPlay, run: playback.togglePlay, data: { 'data-testid': 'agent-world-play' } },
                { id: 'speed', label: speed + '×', shown: true, title: fillTemplate(copy.replaySpeed, { speed: speed + '×' }), disabled: !canPlay, run: playback.nextSpeed, data: { 'data-speed': String(speed) } },
            ]} />
            <TimelineSource copy={copy} playback={playback} value={value} onChange={onChange} commits={commits} historyMessage={historyMessage} branch={branch}
                recorded={recorded} recordedAbsent={recordedAbsent} periodText={periodText} anchor={anchor} onAnchor={setAnchor} selected={selected}
                budget={budget ? <TimelineBudget copy={copy} budget={budget} live={value.mode === 'live'} testId="agent-world-budget-list" /> : null} />
            <TimelinePlot copy={copy} agents={props.agents} playback={playback} commits={commits} selected={selected} selection={[value.commit, value.from, value.to, anchor].join()}
                onReplay={replayCommit} openChanges={openChanges} canScrub={!!onScrub} />
            {/* A recorded time says its moment in its own bar. */}
            <span className="aw-clock" data-testid="agent-world-clock">{period ? null : mmss(playback.cursor * model.span) + ' / ' + mmss(model.span)}</span>
            {budget ? <TimelineBudget copy={copy} budget={budget} live={value.mode === 'live'} /> : null}
        </footer>
    );
}
