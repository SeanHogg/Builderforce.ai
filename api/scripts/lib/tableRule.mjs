import { schemaFacts, source, retain } from './drizzleTables.mjs';

export function tableRule(slug, analyze, decisions, report) {
  const baseline = 'api/scripts/.' + slug + '-baseline.txt';
  return {
    id: 'check:' + slug, scope: 'repo', targets: ['api/src'], whole: true,
    accepts: source, retain, ready: texts => [...texts].some(([p, t]) => source(p) && /pgTable\s*\(/.test(t)),
    ratchet: { ...report, baseline, decisions, name: 'check-' + slug },
    run(texts, _, cache) {
      const facts = schemaFacts(texts, cache);
      if (!facts.tables.size) throw new Error('Parsed zero Drizzle tables');
      return analyze(facts).map(({ key, detail }) => ({
        ...facts.declarations.get(key.split(/[. ]/)[0]), key, message: key + ' — ' + detail,
      }));
    },
  };
}
