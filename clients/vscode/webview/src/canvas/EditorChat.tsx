import { ComposerCommandsProvider } from '@seanhogg/builderforce-brain-embedded';
import type { InitData } from '../bridge/vscodeBridge';
import type { PageCommandPort } from '../chat/pageCommandPort';
import { VsCodeChatSurface } from '../chat/VsCodeChatSurface';
import { useChatSessionAgents } from './useChatSessionAgents';
import { usePageCommands } from './usePageCommands';

const PAGE_COMMANDS: PageCommandPort = { useCommands: usePageCommands, useSessionAgents: useChatSessionAgents };

/** The editor's chat with the commands its own page runs. They are this chat's: a board around it registers its own elsewhere. */
export function EditorChat({ init }: { init: InitData }) {
  return <ComposerCommandsProvider><VsCodeChatSurface init={init} pageCommands={PAGE_COMMANDS} /></ComposerCommandsProvider>;
}
