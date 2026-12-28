import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const roadmapAlignmentToolCatalog = named({
  'roadmap.align_tickets': {
    description:
      'THE one call for "are the open tickets aligned with the roadmap / the specs?" — never read ROADMAP.md or page tasks.list by hand for this. '
      + 'Parses the ROADMAP.md Consolidated Gap Register (every gap: stage, group, tags, summary, spec links), joins it with the project\'s open tickets '
      + '(fan-out copies excluded; a child of a matched ticket counts under its parent) and checks every gap\'s spec link against the spec file\'s real headings. '
      + 'A ticket matches a gap when its title/description contains the gap id or the gap\'s exact spec link, or its title is the same work as the gap summary. '
      + 'Returns { gaps, tickets, gapsByStage, matched, and the three gap lists: gapsWithoutTicket (roadmap work no ticket covers), ticketsWithoutGap (tickets no gap backs), '
      + 'danglingSpecLinks (gap links to a spec heading that does not exist), plus specFilesMissing }; each list is { items, total, truncated }. '
      + 'Reads from the project\'s connected repo (roadmapPath default "ROADMAP.md", optional ref, optional extra specPaths); or pass roadmapAttachmentKey to use an uploaded roadmap '
      + '(the key after /uploads/ in the attachment URL). '
      + 'SPEC MODE — pass specPath (any markdown spec or PRD) to ask "does every open item of this spec have a ticket?": it parses the spec\'s status-table rows '
      + '(ID + Status columns: Incomplete/Complete/Blocked/…), checklist items and gap-register bullets, and joins the incomplete and blocked ones with the chat\'s linked tickets '
      + '(chatId) or else the project\'s open tickets. A ticket covers an item when it names the item id (P25-09, OUT-02, §6.6) or its title is the same work; an auto-captured '
      + '"Code change (N files)" ticket never covers one. Returns { items, openItems, itemsByStatus, tickets, covered, missing } (missing rows carry id, title, status, section, line, blocker); '
      + 'roadmapAttachmentKey then holds the spec instead of the repo file.',
    parameters: obj({
      projectId: N,
      roadmapPath: { ...S, description: 'Repo path of the roadmap (default "ROADMAP.md"). Spec links resolve relative to its directory.' },
      specPaths: { type: 'array', items: S, description: 'Extra spec files (repo paths) to read besides the ones the gaps link to.' },
      ref: { ...S, description: 'Branch or ref to read (default: the repo\'s default branch).' },
      roadmapAttachmentKey: { ...S, description: 'A Brain upload holding the roadmap (or, with specPath, the spec), instead of the repo file.' },
      specPath: { ...S, description: 'Spec mode: repo path of a markdown spec whose open items must each have a ticket.' },
      chatId: { ...N, description: 'Spec mode: join with the tickets linked to this Brain chat instead of the project\'s open tickets.' },
    }, ['projectId']),
    mutates: false,
  },
});
