/**
 * DOES THIS RUN NEED A SHELL? — the one decision that provisions a container.
 *
 * A cloud run lives on its CloudRunnerDO with the git-API tools (read, search, commit a file).
 * A container is the expensive part and exists for one reason: a shell, to run what the run wrote
 * (tests, a build, a linter) or whatever the run was explicitly given a shell tool for. So the
 * prep tick asks this BEFORE it opens anything (`RunSandboxHost.prepare`), and only a run that
 * needs one draws container minutes. Every other run stays on the runner with no container.
 *
 * The facts are the ones the run holds at prep: its ticket (title and description are the plan
 * it was dispatched with) and its dispatch payload (the tools it was handed). The signals are
 * DATA ({@link SHELL_SIGNALS}); a new one is an entry, never a new branch. A run whose need only
 * appears mid-run keeps the git-API tools: the same answer a run with no container bound gets.
 */

/** Why a shell was judged necessary. */
export type ShellNeed = 'tool' | 'test' | 'build' | 'lint' | 'shell';

export interface ShellNeedInput {
  title?: string | null;
  description?: string | null;
  /** The run's dispatch payload (JSON text); its `tools` list can name a shell tool outright. */
  payload?: string | null;
}

/** Tool names that ARE a shell: handing one to a run is asking for a shell. */
export const SHELL_TOOL_NAMES: ReadonlySet<string> = new Set([
  'shell', 'bash', 'sh', 'run_shell', 'run_command', 'exec', 'terminal',
]);

/**
 * What the ticket text asks for. Deliberately narrow on the words that are also ordinary verbs
 * ("build a landing page" is authoring, "the build fails" is a shell job), so a creative ticket
 * does not provision a container.
 */
export const SHELL_SIGNALS: ReadonlyArray<{ need: Exclude<ShellNeed, 'tool'>; pattern: RegExp }> = [
  {
    need: 'test',
    pattern: /\b(tests?|testing|test suite|vitest|jest|pytest|mocha|playwright|cypress|e2e|end-to-end)\b|\bmake (?:it |them )?pass(?:ing)?\b/i,
  },
  {
    need: 'build',
    pattern: /\b(?:npm|pnpm|yarn|bun) (?:run )?build\b|\b(?:the )?build (?:passes|fails|breaks|step|pipeline|script|command|errors?)\b|\bfix(?:ing)? (?:the )?build\b|\bcompil(?:e|ation) (?:errors?|fails?|failures?)\b|\btype-?check(?:ing)?\b|\btsc\b|\bwebpack\b|\bvite build\b|\bmake build\b|\bci (?:fails?|failures?|pipeline|checks?)\b/i,
  },
  {
    need: 'lint',
    pattern: /\b(?:lint|linter|linting|eslint|stylelint|prettier|ruff|flake8|clippy)\b|\bformat(?:ting)? check\b/i,
  },
  {
    need: 'shell',
    pattern: /\b(?:shell|bash|terminal|command[- ]line)\b|\brun (?:the |a )?(?:script|command)\b|\b(?:pip|npm|pnpm|yarn) install\b|\binstall(?:ing)? (?:the )?(?:dependencies|deps|packages)\b|\bcargo (?:build|test|check)\b|\bgo (?:build|test|vet)\b|\bdocker(?:file)?\b/i,
  },
];

/** The shell tool names a payload's `tools` list carries (empty when it names none or is unreadable). */
function payloadShellTools(payload: string | null | undefined): string[] {
  if (!payload) return [];
  try {
    const tools = (JSON.parse(payload) as { tools?: unknown }).tools;
    if (!Array.isArray(tools)) return [];
    return tools.filter((tool): tool is string => typeof tool === 'string' && SHELL_TOOL_NAMES.has(tool.trim().toLowerCase()));
  } catch {
    return [];
  }
}

/** Every reason this run needs a shell; empty when it does not. */
export function shellNeedsOf(input: ShellNeedInput): ShellNeed[] {
  const needs: ShellNeed[] = [];
  if (payloadShellTools(input.payload).length > 0) needs.push('tool');
  const text = `${input.title ?? ''}\n${input.description ?? ''}`;
  for (const { need, pattern } of SHELL_SIGNALS) {
    if (pattern.test(text)) needs.push(need);
  }
  return needs;
}

/** Whether the run needs a shell, and so a container. */
export function runNeedsShell(input: ShellNeedInput): boolean {
  return shellNeedsOf(input).length > 0;
}
