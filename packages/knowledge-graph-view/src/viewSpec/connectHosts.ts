/** The tools an agent can come from (mockup 697-703). Everything ships inside the VSIX; Connect installs the adapter from it. */
import type { ConnectHost } from './agentWorldTypes';

export const CONNECT_HOSTS: readonly ConnectHost[] = [
    { id: 'builderforce', titleKey: 'connectBuilderforceTitle', tagKey: 'connectBuilderforceTag', detailKey: 'connectBuilderforceDetail' },
    { id: 'claude-code', titleKey: 'connectClaudeTitle', tagKey: 'connectClaudeTag', detailKey: 'connectClaudeDetail', connectable: true },
    { id: 'mcp', titleKey: 'connectMcpTitle', tagKey: 'connectMcpTag', detailKey: 'connectMcpDetail', connectable: true },
    { id: 'extensions', titleKey: 'connectExtensionsTitle', tagKey: 'connectExtensionsTag', detailKey: 'connectExtensionsDetail' },
    { id: 'workforces', titleKey: 'connectWorkforcesTitle', tagKey: 'connectWorkforcesTag', detailKey: 'connectWorkforcesDetail' },
];
