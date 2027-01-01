/** The world's breadcrumb (mockup 598, §3): home › each drilled level, the last one current. Hidden at the city itself. */
import { Fragment } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from './agentWorldTypes';
import type { WorldCrumb } from './worldGraph';

export function WorldCrumbs({ copy, crumbs, onCrumb, named }: { copy: AgentWorldCopy; crumbs: readonly WorldCrumb[]; onCrumb: (depth: number) => void; /** The first crumb reads its own name instead of the home icon. */ named?: boolean }) {
    if (crumbs.length < 2) return null;
    return (
        <nav className="hud aw-crumbs" aria-label={copy.home} data-testid="agent-world-crumbs">
            {crumbs.map((crumb, i) => {
                const last = i === crumbs.length - 1;
                return <Fragment key={crumb.depth}>
                    {i > 0 ? <span aria-hidden="true">›</span> : null}
                    {last ? <span aria-current="location">{crumb.name}</span>
                        : <button type="button" className="aw-crumb" aria-label={i === 0 && !named ? copy.home : crumb.name} onClick={() => onCrumb(crumb.depth)}>
                            {i === 0 && !named ?<Icon name="home" size={14} /> : crumb.name}
                        </button>}
                </Fragment>;
            })}
        </nav>
    );
}
