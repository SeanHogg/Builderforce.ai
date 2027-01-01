/** A website: its pages and their sections, and the path from a visitor to a call to action. Visits are not read here. */
import { isMarkupSectionBody, websitePagesFrom, websiteProblems, type WebsitePage, type WebsiteProblem, type WebsiteSection } from '../../website.js';
import { boundedFlow, hop, objectName } from '../flow.js';
import { check, connectedPart, MAX_CHILDREN } from '../parts.js';
import { literal, message, nameOr } from '../text.js';
import type { AnatomyFlowEdge, AnatomyFlowNode, AnatomyObject, ObjectAnatomy, ObjectPart } from '../types.js';

const pagesOf = (object: AnatomyObject): WebsitePage[] => websitePagesFrom({ ...object.data });

const pageId = (page: WebsitePage, index: number) => `page:${index}:${page.id}`;
const sectionId = (page: string, section: WebsiteSection, index: number) => `${page}/section:${index}:${section.id}`;

const sectionPart = (page: string, section: WebsiteSection, index: number): ObjectPart => ({
  id: sectionId(page, section, index), name: nameOr(section.heading, message(`section.${section.kind}`)), icon: 'text', filled: true,
  // A section written as markup has no sentence to quote.
  detail: isMarkupSectionBody(section) ? message(`section.${section.kind}`) : nameOr(section.body, message(`section.${section.kind}`)),
  edit: { field: 'pages' },
});

const pagePart = (page: WebsitePage, index: number): ObjectPart => {
  const id = pageId(page, index);
  return {
    id, name: nameOr(page.name, literal(page.path)), icon: 'page', detail: literal(page.path), filled: page.sections.length > 0, edit: { field: 'pages' },
    children: page.sections.slice(0, MAX_CHILDREN).map((section, at) => sectionPart(id, section, at)),
  };
};

const PROBLEM_RULE: Readonly<Record<WebsiteProblem, string>> = {
  no_fields: 'has_pages', no_pages: 'has_pages', no_hero: 'has_hero', hero_only: 'beyond_hero',
};
const RULES = ['has_pages', 'has_hero', 'beyond_hero'] as const;

export const websiteAnatomy: ObjectAnatomy<'website'> = {
  parts({ object, board }) {
    const pages = pagesOf(object);
    return [
      ...(pages.length ? pages.map(pagePart) : [{
        id: 'pages', name: message('part.pages'), icon: 'page' as const, detail: message('value.empty'), filled: false, edit: { field: 'pages' },
      }]),
      ...connectedPart(object, board),
    ];
  },

  flow({ object }) {
    const pages = pagesOf(object);
    const nodes: AnatomyFlowNode[] = [{ id: 'visitor', label: message('flow.visitor'), kind: 'participant' }];
    const edges: AnatomyFlowEdge[] = [];
    for (const [index, page] of pages.entries()) {
      const id = pageId(page, index);
      nodes.push({ id, label: nameOr(page.name, literal(page.path)), kind: 'participant', partId: id });
      edges.push(hop('visitor', id, 'visit', undefined, message('flow.visited')));
      for (const [at, section] of page.sections.entries()) {
        if (!section.cta) continue;
        const target = sectionId(id, section, at);
        nodes.push({ id: target, label: literal(section.cta), kind: 'participant', partId: target });
        edges.push(hop(id, target, 'click', undefined, message('flow.clicked')));
      }
    }
    return boundedFlow(pages.length ? nodes : [...nodes, { id: object.id, label: objectName(object), kind: 'participant', objectId: object.id }], edges);
  },

  checks({ object }) {
    const pages = pagesOf(object);
    const broken = new Set(websiteProblems({ ...object.data }).map((problem) => PROBLEM_RULE[problem]));
    const partId = pages.length ? pageId(pages[0]!, 0) : 'pages';
    return RULES.map((rule) => check(rule,
      // With no pages there is nothing to look for a hero in.
      broken.has(rule) ? 'fail' : broken.has('has_pages') ? 'unknown' : 'pass', { partId }));
  },
};
