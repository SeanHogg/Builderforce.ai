/**
 * The Environments console's tab ids, in display order: an open environment's tabs (`environments.tabs.<id>`) and
 * the list's tabs (`environments.listTabs.<id>`). Kept out of the component files so they stay component-only.
 */
import type { EnvironmentTab } from './EnvironmentDetail';
import type { EnvironmentListTab } from './EnvironmentList';

export const ENVIRONMENT_TAB_IDS: readonly EnvironmentTab[] = ['services', 'topology', 'logs', 'builds'];
export const ENVIRONMENT_LIST_TAB_IDS: readonly EnvironmentListTab[] = ['running', 'stopped'];
