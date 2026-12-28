import { nameOf, stringValue, walk } from '../../../packages/agent-tools/src/scan/estree.mjs';

const DISPATCHERS = new Set([
  'routeLaneEntry', // the one door into a lane; `maybeAutoRunOnLaneEntry` behind it is router-only (see SINGLE_DOOR below)
  'maybeAutoRunOnLaneEntry',
  'dispatchCloudRunForTask',
  'driveOutstandingSignoffs',
  'coordinateTicket',
  'coordinateCompletedStage',
  'requestRoleRun',
]);

/**
 * Modules that HOLD a dispatch budget and therefore owe it. A leaf dispatcher that simply
 * accepts a flag from its caller (the lane trigger itself, the route handlers a human
 * clicks) is not in scope — the budget belongs to the autonomous caller, not to it.
 */
const BUDGET_HOLDING = [
  'src/application/manager',
  'src/application/runtime/autonomousExecutionSweep.ts',
];

/**
 * Identifiers that make a condition a BUDGET guard.
 *
 * Deliberately NOT `shouldDispatch` / `ownsDispatch`. Those express dispatch OWNERSHIP —
 * "the autonomous executor is the single dispatcher on the cron path" — which is a
 * different ceiling answering a different question. Accepting them here made the check
 * pass on an unreserved stage-5 dispatch, because the whole stage sits inside
 * `if (shouldDispatch) { … }`. A guard that accepts the wrong kind of guard is worse than
 * no guard: it certifies the thing it was written to catch.
 */
const GUARD = /\b(mayStartRun|mayRaceExecutor|mayDispatch|hasRoom|budgetLeft|dispatchBudget|canDispatch|refused)\b/;
/** Argument properties that pass the decision down to the callee. */
const DELEGATES = /\b(dispatch|mayStartRun|mayRaceExecutor|force)\s*:/;

/**
 * Sites that legitimately dispatch without a local budget reference.
 * Every entry states WHY, because an unexplained allowlist entry is how a guard rots.
 */
const ALLOWLIST = new Map([
  [
    'src/application/manager/coordinateTicket.ts',
    'Takes an explicit `dispatch` flag and honours it at each site; the budget belongs to '
    + 'its callers (the manager pass, the triage remedy, the human-clicked route).',
  ],
]);

/**
 * SINGLE DOOR: `routeLaneEntry` decides which engine runs a lane (the manager for a managed
 * board, the SwimlaneCoordinator for a staged lane, else the one-agent trigger). The one-agent
 * trigger `maybeAutoRunOnLaneEntry` is exported for the router and its own tests only; a
 * production module importing it is a second door that bypasses the coordinator.
 */
const SINGLE_DOOR_IMPORT = 'maybeAutoRunOnLaneEntry';
const SINGLE_DOOR_MODULE = 'laneEntryTrigger';
const SINGLE_DOOR_OWNER = 'src/application/swimlane/laneEntryTrigger.ts';


const inScope = rel => BUDGET_HOLDING.some(prefix => rel === prefix || rel.startsWith(prefix + '/'));
export const dispatchRule = {
  id: 'check:dispatch-budget', scope: 'repo', targets: ['api/src'], message: 'Guard dispatch with a budget reservation.',
  candidate: (file, text) => file.startsWith('api/src/') && file.endsWith('.ts') && !file.endsWith('.test.ts') &&
    (inScope(file.slice(4)) || text.includes(SINGLE_DOOR_IMPORT) || text.includes(SINGLE_DOOR_MODULE)),
  inspect: dispatch,
};

function dispatch(file, parsed) {
  const rel = file.slice(4);
  const source = parsed.text;
  const violations = [];
  if (rel !== SINGLE_DOOR_OWNER && (source.includes(SINGLE_DOOR_IMPORT) || source.includes(SINGLE_DOOR_MODULE))) {
    const probe = parsed;
    const flag = (node, how) => {
      violations.push({ line: probe.lineOf(node.start), message: how + ' ' + SINGLE_DOOR_IMPORT + '. Enter through routeLaneEntry.' });
    };
    const namesDoor = (specifiers) => specifiers.some((e) => nameOf(e.type === 'ImportSpecifier' ? e.imported : e.local) === SINGLE_DOOR_IMPORT);
    const isDoorModule = (spec) => /(^|\/)laneEntryTrigger(\.[a-z]+)?$/.test(stringValue(spec) ?? '');
    walk(probe.program, (node) => {
      // import { maybeAutoRunOnLaneEntry } from '…'
      if (node.type === 'ImportDeclaration' && namesDoor(node.specifiers.filter((s) => s.type === 'ImportSpecifier'))) flag(node, 'imports');
      // export { maybeAutoRunOnLaneEntry } from '…'  (a re-export is a second door in one hop)
      if (node.type === 'ExportNamedDeclaration' && node.source && namesDoor(node.specifiers)) flag(node, 're-exports');
      // import('…/laneEntryTrigger') - a dynamic import hands back the whole module, so the door comes with it.
      if (node.type === 'ImportExpression' && isDoorModule(node.source)) flag(node, 'dynamically imports the module that exports');
    });
  }
  if (!inScope(rel) || ALLOWLIST.has(rel)) return violations;


  const text = parsed.text;
  const lines = text.split(/\r?\n/);
  const textOf = (node) => text.slice(node.start, node.end);

  /** `// dispatch-budget: exempt — …` on or just above the call. */
  function isExempt(call) {
    const line = parsed.lineOf(call.start) - 1;
    for (let i = Math.max(0, line - 6); i <= line; i += 1) {
      if (/dispatch-budget:\s*exempt/.test(lines[i] ?? '')) return true;
    }
    return false;
  }

  /**
   * An EARLY-RETURN guard in the same block: `if (!args.mayStartRun) return nothing;`
   * before the statement that dispatches. This is the dominant shape in `applyRemedy`,
   * where each remedy branch refuses up front and then acts unconditionally.
   */
  function hasEarlyReturnGuard(statements, stmt) {
    const index = statements.indexOf(stmt);
    if (index < 0) return false;
    for (let i = 0; i < index; i += 1) {
      const s = statements[i];
      if (s.type !== 'IfStatement' || s.alternate) continue;
      if (!GUARD.test(textOf(s.test))) continue;
      const branch = s.consequent.type === 'BlockStatement' ? s.consequent.body[0] : s.consequent;
      if (branch && ['ReturnStatement', 'BreakStatement', 'ContinueStatement', 'ThrowStatement'].includes(branch.type)) {
        return true;
      }
    }
    return false;
  }

  /** A class or object-literal method (what the compiler API called a MethodDeclaration): the climb stops there. */
  const isMethod = (node) => (node.type === 'MethodDefinition' && node.kind === 'method') || (node.type === 'Property' && node.method === true);

  /** Is this call reserved, guarded, or delegating? Walks OUT from the call site. `ancestors` runs root-first to the call's parent. */
  function isAccountedFor(call, ancestors) {
    if (DELEGATES.test(textOf(call))) return true;
    if (isExempt(call)) return true;
    let child = call;
    for (let i = ancestors.length - 1; i >= 0; i -= 1) {
      const node = ancestors[i];
      if (node.type === 'BlockStatement' && hasEarlyReturnGuard(node.body, child)) return true;
      if (node.type === 'SwitchCase' && hasEarlyReturnGuard(node.consequent, child)) return true;
      // (a) inside a `.spend(fn, …)` callback — reserve-then-dispatch by construction.
      if (
        node.type === 'CallExpression'
        && node.callee.type === 'MemberExpression'
        && !node.callee.computed
        && node.callee.property.type === 'Identifier'
        && node.callee.property.name === 'spend'
      ) return true;
      // (b) guarded by a budget-ish condition.
      if (node.type === 'IfStatement' && GUARD.test(textOf(node.test))) return true;
      if (node.type === 'ConditionalExpression' && node.test !== child && GUARD.test(textOf(node.test))) return true;
      if (node.type === 'LogicalExpression' && node.operator === '&&' && GUARD.test(textOf(node.left))) return true;
      // Stop at the enclosing function — a guard further out is too far to be meaningful.
      if (node.type === 'FunctionDeclaration' || isMethod(node)) break;
      child = node;
    }
    return false;
  }

  walk(parsed.program, (node, ancestors) => {
    if (node.type !== 'CallExpression') return;
    const callee = node.callee.type === 'Identifier'
      ? node.callee.name
      : (node.callee.type === 'MemberExpression' && !node.callee.computed && node.callee.property.type === 'Identifier' ? node.callee.property.name : null);
    if (callee && DISPATCHERS.has(callee) && !isAccountedFor(node, ancestors)) {
      violations.push({ line: parsed.lineOf(node.start), message: callee + ' starts a billable run without a budget reservation.' });
    }
  });
  return violations;
}
