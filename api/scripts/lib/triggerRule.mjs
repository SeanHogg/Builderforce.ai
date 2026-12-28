const PALETTE = 'frontend/src/domains/workflow/domain/stepKinds/connect.ts';
const DOMAIN = 'api/src/domain/workflowTriggers.ts';

/** The `triggerType` select's `options: [...]` array in the palette. */
function paletteTriggerTypes(source) {
  const anchor = source.indexOf("key: 'triggerType'");
  if (anchor === -1) throw new Error("stepKinds/connect.ts no longer declares a 'triggerType' field");
  const optionsAt = source.indexOf('options: [', anchor);
  if (optionsAt === -1) throw new Error("the 'triggerType' field no longer declares options");
  const close = source.indexOf(']', optionsAt);
  return [...source.slice(optionsAt, close).matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

/** The union of EVENT_TRIGGER_TYPES and the transport types spread into
 *  ACTIVATABLE_TRIGGER_TYPES. */
function activatableTypes(source) {
  const read = (name) => {
    const at = source.indexOf(`export const ${name} = [`);
    if (at === -1) throw new Error(`workflowTriggers.ts no longer exports ${name}`);
    const close = source.indexOf('] as const', at);
    return [...source.slice(at, close).matchAll(/'([^']+)'/g)].map((m) => m[1]);
  };
  return new Set([...read('EVENT_TRIGGER_TYPES'), ...read('ACTIVATABLE_TRIGGER_TYPES')]);
}

export const triggerRule = {
  id: 'check:trigger-palette', scope: 'repo', targets: [PALETTE, DOMAIN], whole: true,
  accepts: path => path === PALETTE || path === DOMAIN,
  ready: texts => texts.has(PALETTE) && texts.has(DOMAIN),
  run(texts) {
    const palette = paletteTriggerTypes(texts.get(PALETTE));
    const activatable = activatableTypes(texts.get(DOMAIN));
    const findings = [];
    for (const type of palette) if (type !== 'manual' && !activatable.has(type)) {
      findings.push({ file: PALETTE, line: 1, message: 'No runtime trigger for ' + type });
    }
    for (const type of activatable) if (!palette.includes(type)) {
      findings.push({ file: DOMAIN, line: 1, message: 'Trigger missing from palette ' + type });
    }
    return findings;
  },
};
