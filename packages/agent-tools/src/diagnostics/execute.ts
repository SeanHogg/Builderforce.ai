import { getTool } from './toolDefinitions.js';
import { applyMaturityFramework, maturityFramework, type MaturityFrameworkId } from './maturityFrameworks.js';
import { localizeTool, toolCopy } from './toolMessages.js';
import { resultCopy } from './resultCopy.js';
import { DEFAULT_TOOL_LOCALE, type ToolLocale } from './locales.js';
import { scoreQuestionnaire, scoreQuiz, type ToolResult } from './toolTypes.js';

export function computeDiagnostic(
  id: string,
  input: Record<string, number>,
  framework?: MaturityFrameworkId,
  locale: ToolLocale = DEFAULT_TOOL_LOCALE,
): ToolResult | null {
  const source = getTool(id);
  if (!source || source.kind === 'analyzer') return null;
  const tool = localizeTool(source, locale);
  // The shared scorers are called DIRECTLY rather than through `tool.score()`,
  // because that method closes over the registry's English `this`. Running them
  // over the localized tool is what makes a questionnaire's RESULT translated
  // — its section names and advancement actions come from the tool itself, so
  // there is no second catalog to keep in step with the first.
  const copy = resultCopy(locale);
  const result = tool.kind === 'calculator' ? tool.compute(input)
    : tool.kind === 'questionnaire' ? scoreQuestionnaire(tool, input, copy)
    : scoreQuiz(tool, input, copy);
  return applyMaturityFramework(result, maturityFramework(framework));
}

export function analyzeDiagnostic(id: string, input: Record<string, string>, locale: ToolLocale = DEFAULT_TOOL_LOCALE): ToolResult | null {
  const tool = getTool(id);
  if (!tool || tool.kind !== 'analyzer') return null;
  // The FIELDS are localized by `getDefinition` like every other definition;
  // the findings are localized here, by handing `analyze()` the copy lookup for
  // this locale. Both halves come out of the same four catalogs, so a French
  // visitor can no longer get a translated résumé-scorer form with English
  // findings under it. `analyze` stays pure — the copy is a parameter.
  return tool.analyze(input, toolCopy(tool, locale));
}
