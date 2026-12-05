/**
 * One row and bar per code analyzer under "Map the code". An analyzer reports no percentage, so its bar shows its state:
 * empty while waiting, moving while it runs (with the time so far and its limit), full once it ended.
 */

import { useEffect, useState } from 'react';
import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import type { ReviewAnalyzerTools } from '../../runPorts';
import type { ThemeTone } from '../../scene/themeColors';
import { Bar } from '../drawers/ui';
import { TYPE } from '../ui/type';
import { spanText } from './runModel';

/** How often the running analyzer's elapsed time is redrawn: one can run for minutes without posting anything. */
const TICK_MS = 1000;

type Tool = ReviewAnalyzerTools['tools'][number];
interface RowView { detail: string; frac: number; tone?: ThemeTone; indeterminate?: boolean }

function rowView(labels: KnowledgeGraphLabels, tool: Tool, limitMs: number, live: boolean, now: number): RowView {
    const r = labels.surface.run.review;
    switch (tool.state) {
        case 'pending': return { detail: r.analyzerWaiting, frac: 0 };
        case 'running': return live
            ? { detail: fillTemplate(r.analyzerRunning, { elapsed: spanText(labels, now - (tool.startedAt ?? now)), limit: spanText(labels, limitMs) }), frac: 0, indeterminate: true }
            : { detail: r.analyzerStopped, frac: 0 };
        case 'complete': return { detail: tool.ms !== undefined ? spanText(labels, tool.ms) : '', frac: 1, tone: 'agrees' };
        case 'failed': return { detail: r.analyzerFailed, frac: 1, tone: 'errorText' };
        case 'not_measured': return { detail: r.analyzerNotMeasured, frac: 0 };
    }
}

export function AnalyzerBars({ labels, tools, live }: { labels: KnowledgeGraphLabels; tools: ReviewAnalyzerTools; /** False once the run ended: nothing is running any more. */ live: boolean }) {
    const [now, setNow] = useState(Date.now);
    const ticking = live && tools.tools.some((t) => t.state === 'running');
    useEffect(() => {
        if (!ticking) return undefined;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), TICK_MS);
        return () => clearInterval(timer);
    }, [ticking]);
    // A single analyzer is already the step's own bar.
    if (tools.tools.length <= 1) return null;
    return (
        <ul data-testid="kg-analyzer-bars" style={{ listStyle: 'none', margin: 0, paddingBlock: 0, paddingInline: '22px 0', display: 'grid', gap: 8 }}>
            {tools.tools.map((tool) => {
                const view = rowView(labels, tool, tools.limitMs, live, now);
                return (
                    <li key={tool.name} data-state={tool.state} title={tool.error} style={{ display: 'grid', gap: 3 }}>
                        <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                            <span style={{ ...TYPE.monoName, flex: 1, minWidth: 0 }}>{tool.name}</span>
                            <span style={TYPE.meta}>{view.detail}</span>
                        </span>
                        <Bar frac={view.frac} label={tool.name} {...(view.tone ? { tone: view.tone } : {})} {...(view.indeterminate ? { indeterminate: true } : {})} />
                    </li>
                );
            })}
        </ul>
    );
}
