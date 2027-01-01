/** Every code the session-agent panels word by a built key has its sentence in every language. */
import { expect, it } from 'vitest';
import { LOCALES } from '@/i18n/config';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { ASKABLE_TOOLS, toolLabelKey } from '@/lib/sessionAgents/agentDuty';
import { AGENT_STEPS, NEXT_ACTIONS } from '@/lib/sessionAgents/agentSteps';
import { RUNTIME_STOPPED, STEP_LIMIT } from '@builderforce/agent-workforce/session-run/contract';
import { SUGGESTED_LEADS } from '@/lib/sessionAgents/sessionAgentRoster';

const CATALOGS = { en, zh, es, fr, de } as Record<string, { sessionAgents: unknown }>;
const KEYS = [
  ...AGENT_STEPS.map((step) => `panel.step.${step}`),
  ...NEXT_ACTIONS.map((action) => `next.${action}`),
  ...ASKABLE_TOOLS.map((tool) => `access.tool.${toolLabelKey(tool)}`),
  ...SUGGESTED_LEADS.map(({ area }) => `picker.area.${area}`),
  ...[RUNTIME_STOPPED, STEP_LIMIT].map((code) => `validate.error.${code}`),
  ...['running', 'unresponsive', 'succeeded', 'failed', 'cancelled'].flatMap((status) => [`picker.run.${status}`, `watch.status.${status}`]),
];

it.each(LOCALES)('%s words every step, action, tool, area and end', (locale) => {
  const sentence = (key: string) => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], CATALOGS[locale]!.sessionAgents);
  expect(KEYS.filter((key) => typeof sentence(key) !== 'string')).toEqual([]);
});
