/** The shell's header, to the mockup (583-592): brand, project menu, methodology strip, then the tools (Views, search with Pinpoint, More). Presentation only; state is the shell's. Drawn only where the host has no page header of its own. */
import { Icon, IconBar } from '@builderforce/design-system/react';
import { DEFAULT_STAGES } from './worldMenus';
import type { AgentWorldCopy, LibraryAction, AgentWorldSurfaceProps } from './agentWorldTypes';
import { MenuItem, PopMenu } from './PopMenu';
import { stageStrip, WorldHeaderTools, type WorldHeaderToolsProps } from './WorldHeaderTools';

export type { WorldHeaderPlace } from './WorldHeaderTools';

const LIBRARY: readonly { id: LibraryAction; labelKey: keyof AgentWorldCopy; icon: 'folder' | 'add-object' | 'share-canvas' }[] = [
    { id: 'open', labelKey: 'openLibrary', icon: 'folder' },
    { id: 'new', labelKey: 'newProject', icon: 'add-object' },
    { id: 'share', labelKey: 'share', icon: 'share-canvas' },
];

export interface WorldHeaderProps extends WorldHeaderToolsProps {
    siteName?: string | undefined;
    projects?: readonly { id: string; title: string; current?: boolean }[] | undefined;
    workspacePicker?: AgentWorldSurfaceProps['workspacePicker'];
    onProject?: ((id: string) => void) | undefined;
    onLibrary: (action: LibraryAction, label: string) => void;
}

export function WorldHeader({ siteName, workspacePicker, projects, onProject, onLibrary, ...tools }: WorldHeaderProps) {
    const { copy, graph, stages, onStage } = tools;
    const title = (workspacePicker && siteName) ?? graph?.sites.find(s => s.rootId === graph.root)?.title ?? siteName ?? graph?.sites[0]?.title ?? copy.signTitle;
    const strip = stageStrip(copy, stages);
    return (
        <header className="aw-header" data-testid="agent-world-header">
            <span className="aw-brand"><Icon name="three-d" size={20} /><span className="hx-1700">{copy.brand}</span></span>
            <PopMenu className="aw-project" testId="agent-world-project" label={copy.projectMenu} title={copy.projectMenu + ': ' + title}
                summary={<><Icon name="folder" size={16} /><span className="lbl">{title} <span aria-hidden="true">▾</span></span></>}>
                {close => <>
                    {workspacePicker && <>
                        <MenuItem icon={<Icon name="globe" size={14} />} onClick={workspacePicker.open}>{workspacePicker.label}</MenuItem>
                        <MenuItem icon={<Icon name="folder" size={14} />} onClick={() => onLibrary('open', workspacePicker.projectLabel)}>{workspacePicker.projectLabel}</MenuItem>
                    </>}
                    {projects?.length ? <><h6>{copy.projectHeading}</h6>{projects.map(p =>
                        <MenuItem key={p.id} icon={<Icon name="home" size={14} />} current={p.current} onClick={() => { onProject?.(p.id); close(); }}>{p.title}</MenuItem>)}</> : null}
                    <h6>{graph?.sitesLabel ?? copy.sitesHeading}</h6>
                    {graph?.sites.length ? graph.sites.map(s =>
                        <MenuItem key={s.rootId} icon={<Icon name="globe" size={14} />} current={s.rootId === graph.root} onClick={() => { graph.selectRoot(s.rootId); close(); }}>{s.title}</MenuItem>)
                        : <p className="aw-pop__note">{title}</p>}
                    <h6>{copy.library}</h6>
                    {LIBRARY.filter(item => !workspacePicker || item.id !== 'open').map(item => <MenuItem key={item.id} icon={<Icon name={item.icon} size={14} />} testId={`agent-world-library-${item.id}`}
                        onClick={() => { onLibrary(item.id, copy[item.labelKey]); close(); }}>{copy[item.labelKey]}</MenuItem>)}
                    <p className="aw-pop__note">{copy.saved}</p>
                </>}
            </PopMenu>
            <IconBar className="aw-stage-strip meth" mode="toggle" steps label={copy.stagesHeading} data={{ 'data-testid': 'agent-world-stages' }}
                value={strip.find(row => row.current)?.id ?? null} onPick={onStage}
                items={strip.map(row => ({ id: row.id, label: row.title, icon: DEFAULT_STAGES.find(stage => stage.id === row.id)?.icon, title: row.desc ?? row.title, data: { 'data-ready': row.ready ? 'true' : undefined } }))} />
            <span className="aw-spacer" />
            <WorldHeaderTools {...tools} />
        </header>
    );
}
