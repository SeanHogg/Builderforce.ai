/** The shell's own project menu (mockup `#project`): the workspace, its projects, this project's sites and the library. A host with its own project picker passes that to the header instead. */
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy, AgentWorldSurfaceProps, LibraryAction } from './agentWorldTypes';
import { HeaderFold } from './headerFold';
import { MenuItem, PopMenu } from './PopMenu';
import type { GraphChrome } from './worldGraph';

const LIBRARY: readonly { id: LibraryAction; labelKey: keyof AgentWorldCopy; icon: 'folder' | 'add-object' | 'share-canvas' }[] = [
    { id: 'open', labelKey: 'openLibrary', icon: 'folder' },
    { id: 'new', labelKey: 'newProject', icon: 'add-object' },
    { id: 'share', labelKey: 'share', icon: 'share-canvas' },
];

/** What the people in the folded header open stands over the page, and is not a press outside this menu. */
const HEADER_LAYERS = '[role="dialog"]';

export interface WorldProjectMenuProps extends Pick<AgentWorldSurfaceProps, 'siteName' | 'projects' | 'workspacePicker' | 'onProject'> {
    copy: AgentWorldCopy;
    graph: GraphChrome | null;
    onLibrary: (action: LibraryAction, label: string) => void;
}

export function WorldProjectMenu({ copy, graph, siteName, workspacePicker, projects, onProject, onLibrary }: WorldProjectMenuProps) {
    const title = (workspacePicker && siteName) ?? graph?.sites.find(s => s.rootId === graph.root)?.title ?? siteName ?? graph?.sites[0]?.title ?? copy.signTitle;
    return (
        <PopMenu className="aw-project" testId="agent-world-project" label={copy.projectMenu} title={copy.projectMenu + ': ' + title} summaryClassName="aw-header__btn" layers={HEADER_LAYERS}
            summary={<><span className="lbl">{title}</span><Icon name="chevron-down" size={12} /></>}>
            {close => <>
                <HeaderFold onLeave={close} />
                {workspacePicker && <>
                    <MenuItem icon={<Icon name="globe" size={14} />} onClick={workspacePicker.open}>{workspacePicker.label}</MenuItem>
                    <MenuItem icon={<Icon name="folder" size={14} />} onClick={() => onLibrary('open', workspacePicker.projectLabel)}>{workspacePicker.projectLabel}</MenuItem>
                </>}
                {projects?.length ? <><h6>{copy.projectHeading}</h6>{projects.map(p =>
                    <MenuItem key={p.id} icon={<Icon name="home" size={14} />} {...(p.current !== undefined && { current: p.current })} onClick={() => { onProject?.(p.id); close(); }}>{p.title}</MenuItem>)}</> : null}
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
    );
}
