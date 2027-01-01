/** The World as a host draws it: the shared shell, taking only what the contract gave (`worldHostProps`) for everything the contract covers. */

import type { ReactElement } from 'react';
import { AgentWorldSurface as Shell } from './AgentWorldSurface';
import type { AgentWorldSurfaceProps } from './agentWorldTypes';
import type { WorldHostProps } from './worldHostContract';

export type HostedSurfaceProps = Omit<AgentWorldSurfaceProps, keyof WorldHostProps> & WorldHostProps;

export const AgentWorldSurface: (props: HostedSurfaceProps) => ReactElement = Shell;
