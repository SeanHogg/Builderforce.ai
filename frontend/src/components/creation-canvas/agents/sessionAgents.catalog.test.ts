/** Every code the session-agent panels word by a built key has its sentence in every language. */
import { expect, it, vi } from 'vitest';
import { LOCALES } from '@/i18n/config';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { ASKABLE_TOOLS, toolLabelKey } from '@/lib/sessionAgents/agentDuty';
import { SEAT_LINES } from '@/lib/sessionAgents/agentSeatLine';
import { AGENT_STEPS, NEXT_ACTIONS, WORK_STATUSES } from '@/lib/sessionAgents/agentSteps';
import { AGENT_AREAS } from '@builderforce/agent-world/identity';
import { PICKER_GROUPS } from '@/lib/sessionAgents/sessionAgentRoster';
import { START_FAILURES } from './AgentRunPane';
import { WORDED_ERRORS } from './AgentValidatePane';

vi.mock('@/components/creation-sessions/SessionScheduleSettings', () => ({ SessionScheduleSettings: () => null }));

const CATALOGS = { en, zh, es, fr, de } as Record<string, { sessionAgents: unknown }>;
const KEYS = [
  ...AGENT_STEPS.map((step) => `panel.step.${step}`),
  ...NEXT_ACTIONS.map((action) => `next.${action}`),
  ...WORK_STATUSES.map((status) => `panel.status.${status}`),
  ...ASKABLE_TOOLS.map((tool) => `access.tool.${toolLabelKey(tool)}`),
  ...PICKER_GROUPS.map((group) => `picker.group.${group}`),
  ...AGENT_AREAS.flatMap((area) => [`picker.area.${area}`, `picker.section.${area}`]),
  ...SEAT_LINES.map((line) => `picker.seat.${line}`),
  ...WORDED_ERRORS.map((code) => `validate.error.${code}`),
  ...START_FAILURES.map((code) => `run.failure.${code}`),
  ...['none', 'noPreview', 'stopped', 'running'].map((app) => `run.app.${app}`),
  ...['running', 'unresponsive', 'succeeded', 'failed', 'cancelled'].flatMap((status) => [`picker.run.${status}`, `watch.status.${status}`]),
];

it.each(LOCALES)('%s words every step, action, tool, area and end', (locale) => {
  const sentence = (key: string) => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], CATALOGS[locale]!.sessionAgents);
  expect(KEYS.filter((key) => typeof sentence(key) !== 'string')).toEqual([]);
});

it.each(LOCALES)('regression: %s calls an area what the menu calls its town, and its lead by the same name', (locale) => {
  const { nav, sessionAgents } = CATALOGS[locale] as unknown as { nav: { stage: Record<string, string> }; sessionAgents: { picker: Record<'section' | 'area', Record<string, string>> } };
  for (const area of AGENT_AREAS) {
    expect(sessionAgents.picker.section[area]).toBe(nav.stage[area]);
    expect(sessionAgents.picker.area[area]).toContain(nav.stage[area]);
  }
});

it.each(LOCALES)('regression: %s counts what an agent changes and what it reads each with its own plural', (locale) => {
  const { picker } = CATALOGS[locale]!.sessionAgents as { picker: { seat: { both: string } } };
  expect(picker.seat.both).toMatch(/\{changes, plural, .*\{reads, plural, /);
});
