import { TOOLS, getTool } from './toolDefinitions.js';
import { localizeTool, toolCatalog, TRANSLATED_TOOL_LOCALES } from './toolMessages.js';
import { DEFAULT_TOOL_LOCALE, type ToolLocale } from './locales.js';
import { supportsMaturityFrameworks, type MaturityFrameworkId } from './maturityFrameworks.js';
import { analyzeDiagnostic, computeDiagnostic } from './execute.js';
import { toDefinition, toSummary, type ToolDefinition, type ToolSummary, type ToolResult } from './toolTypes.js';

/**
 * What language the tools in a response are actually in.
 *
 * `list` and `getDefinition` degrade to English for a locale with no catalog
 * rather than failing — right for a public page, wrong to do SILENTLY, because
 * the client then renders an English tool under a French chrome with no way to
 * say so. This block is the honest half: the locale asked for, whether the
 * content came back in it, and the locales it could have.
 */
export interface ToolLocalization {
  locale: ToolLocale;
  /** True when the content is served in `locale` — English needs no catalog,
   *  every other locale needs one. */
  translated: boolean;
  /** The locales a catalog exists for; English is implied. */
  translatedLocales: readonly ToolLocale[];
}

export class DiagnosticCatalog {
  constructor(readonly hasDataDriven: (id: string) => boolean = () => false) {}

  /** How `list` / `getDefinition` will answer for a locale — computed here, once,
   *  so no route re-derives "is this locale translated" from the catalog itself. */
  toolLocalization(locale: ToolLocale = DEFAULT_TOOL_LOCALE): ToolLocalization {
    return {
      locale,
      translated: locale === DEFAULT_TOOL_LOCALE || toolCatalog(locale) !== undefined,
      translatedLocales: TRANSLATED_TOOL_LOCALES,
    };
  }

  /** Public — list every free tool (client-safe summaries + data-mode flag), in
   *  the caller's language. */
  list(locale: ToolLocale = DEFAULT_TOOL_LOCALE): ToolSummary[] {
    return TOOLS.map((tool) => {
      const t = localizeTool(tool, locale);
      return { ...toSummary(t), hasDataDriven: this.hasDataDriven(t.id), supportsMaturityFrameworks: supportsMaturityFrameworks(t) };
    });
  }

  /** Public — a tool's full definition (questions / inputs, no compute fn), in
   *  the caller's language. */
  getDefinition(id: string, locale: ToolLocale = DEFAULT_TOOL_LOCALE): ToolDefinition | null {
    const tool = getTool(id);
    if (!tool) return null;
    const localized = localizeTool(tool, locale);
    return { ...toDefinition(localized), hasDataDriven: this.hasDataDriven(id), supportsMaturityFrameworks: supportsMaturityFrameworks(localized) };
  }

  /**
   * Pure compute — runs the tool's scorer over the supplied input
   * (calculator values or questionnaire answers). No tenant data is read, so
   * this is safe to expose publicly for the free preview.
   *
   * `framework` re-lenses a maturity scorecard into COBIT / ITIL domains. It runs
   * over the SAME scored result, so a self-assessment and its telemetry twin can
   * never report different numbers under a lens.
   */
  compute(
    id: string,
    input: Record<string, number>,
    framework?: MaturityFrameworkId,
    locale: ToolLocale = DEFAULT_TOOL_LOCALE,
  ): ToolResult | null {
    return computeDiagnostic(id, input, framework, locale);
  }

  /**
   * Pure analysis — runs an analyzer over the supplied DOCUMENTS.
   *
   * Separate from {@link compute} because the input map is string-valued: an
   * analyzer reads prose the person wrote, where every other kind scores numbers
   * they picked from choices we wrote. Equally pure, so equally safe to expose
   * publicly for the free preview.
   */
  analyze(id: string, input: Record<string, string>, locale: ToolLocale = DEFAULT_TOOL_LOCALE): ToolResult | null {
    return analyzeDiagnostic(id, input, locale);
  }
}
