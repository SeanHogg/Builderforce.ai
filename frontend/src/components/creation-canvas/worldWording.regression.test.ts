import { describe, expect, it } from 'vitest';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';

/**
 * The board went away: it is a session, or the World's ground (docs/specs/agent-world-systems.md §2). So no text of the web canvas,
 * the World or the pages that describe them says "board", unless it names another thing. New texts are covered without being listed.
 */
const NAMESPACES = [
  'agentWorldShell', 'brain', 'calendar', 'canvas', 'canvasLibrary', 'commerce', 'components', 'composerCommands', 'creationCanvas', 'embedded',
  'featuresPage', 'financeHub', 'form', 'guest', 'knowledge', 'ltiDeepLink', 'ltiLaunch', 'marketingNav', 'marketplaceCreations',
  'marketplaceListing', 'nav', 'objectAnatomy', 'outcomeMetrics', 'poll', 'replay', 'roomStations', 'runDelta', 'salesHub', 'sessionAgents',
  'sessions', 'team', 'templates', 'toolReference',
] as const;

/** A key, or the start of several, whose "board" is another thing, and which. */
const ALLOWED: Record<string, string> = {
  'creationCanvas.hiring.column.board': 'the job board an applicant came from',
  'creationCanvas.investorMilestoneHint': 'the pack for the board of directors',
  'creationCanvas.jobDistribution.': 'job boards',
  'creationCanvas.miro.': 'Miro calls its own documents boards',
  'creationCanvas.object.dispatchBoard': 'a dispatch board',
  'creationCanvas.objectDescription.component': 'a task board placed as an object',
  'creationCanvas.objectDescription.dispatchBoard': 'a dispatch board',
  'creationCanvas.objectDescription.ethicsApproval': 'the ethics review board (IRB)',
  'creationCanvas.operations.label.dispatchBoard': 'a dispatch board',
  'financeHub.reports.blurb': 'the pack for the board of directors',
  'financeHub.reports.needFrame': 'the pack for the board of directors',
  'financeHub.reports.noBoards': 'the pack for the board of directors',
  'financeHub.reports.recipientsPlaceholder': 'an example address of the board of directors',
  'financeHub.reports.type.board_pack': 'the pack for the board of directors',
  'nav.tab.boards': 'task boards',
  'roomStations.metrics.title': 'the metrics board on a room\'s wall',
  'templates.outputKind.tasks': 'tickets on the task board',
};

/** In these languages the same word is also a table, a dashboard, a whiteboard or a kanban, so the English text decides. */
const SAME_WORD = /\b(tables?|dashboards?|whiteboard|scoreboard|scorecard|kanban)\b/i;
const CATALOGS: [string, unknown, RegExp][] = [
  ['en', en, /\bboards?\b/i], ['de', de, /\bboard/i], ['es', es, /tablero/i], ['fr', fr, /tableau/i], ['zh', zh, /看板|画板/],
];

/** Every string under a catalog node, by its key. */
function texts(node: unknown, key: string, found = new Map<string, string>()): Map<string, string> {
  if (typeof node === 'string') found.set(key, node);
  else if (node && typeof node === 'object') for (const [part, child] of Object.entries(node)) texts(child, `${key}.${part}`, found);
  return found;
}
const textsOf = (catalog: unknown) => new Map(NAMESPACES.flatMap((name) => [...texts((catalog as Record<string, unknown>)[name], name)]));
const allowed = (key: string) => Object.keys(ALLOWED).find((entry) => (entry.endsWith('.') ? key.startsWith(entry) : key === entry));
/** A placeholder's name is not read by anybody. */
const read = (text: string) => text.replace(/\{\w+\}/g, '');
const english = textsOf(en);

describe('regression: the World still spoke of a board', () => {
  it.each(CATALOGS)('regression: %s names the session or the ground in every text of these namespaces', (language, catalog, board) => {
    const still = [...textsOf(catalog)].filter(([key, text]) => board.test(read(text)) && !allowed(key)
      && (language === 'en' || !SAME_WORD.test(english.get(key) ?? '')));
    expect(still.map(([key, text]) => `${key}: ${text}`)).toEqual([]);
  });

  it('every namespace is in the catalog, and every exception still names something', () => {
    for (const name of NAMESPACES) expect([...english.keys()].some((key) => key.startsWith(`${name}.`)), name).toBe(true);
    const used = new Set([...english].filter(([, text]) => /\bboards?\b/i.test(read(text))).map(([key]) => allowed(key)));
    expect(Object.keys(ALLOWED).filter((entry) => !used.has(entry))).toEqual([]);
  });
});
