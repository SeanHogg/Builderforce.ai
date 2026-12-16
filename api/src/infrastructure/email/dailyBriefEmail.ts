/**
 * The Daily AI Brief email: subject `Daily AI Brief — {headline}`, the top five items, the three
 * recommendations, a link to the full issue on the blog, and a footer that says what this mail is
 * and how to stop it. LIFECYCLE mail (the `digests` preference): the caller goes through
 * `sendLifecycleEmail`, which checked consent and supplies the unsubscribe URL this template is
 * obliged to render (the shared footer renders it).
 *
 * Its own module with its own copy table (the `spawnParentEmail.ts` precedent) rather than more
 * lines in the already huge `EmailService.ts` / `emailMessages.ts`. It composes the shared chrome
 * (`deliver`, `p`, `cta`, `MUTED`); the table is typed over every locale, so a missing translation
 * is a compile error. The CHROME is localized; the brief CONTENT (titles, summaries, rationale) is
 * English LLM output and is escaped here, never re-escaped by `render()`.
 */
import { BRIEF_PATHS, type EvidenceLevel, type RadarCategory } from '@builderforce/ai-brief-contract';
import { escapeHtml } from '@builderforce/creation-canvas-contract';
import { cta, deliver, MUTED, p, type EmailEnv } from './EmailService';
import { emailCopy } from './emailMessages';
import { DEFAULT_EMAIL_LOCALE, type EmailLocale } from './emailLocale';

/** Items shown in the email; the issue page carries the full set. */
export const BRIEF_EMAIL_ITEM_LIMIT = 5;

/** The product name in the subject is not translated. */
export const BRIEF_SUBJECT_PREFIX = 'Daily AI Brief';

interface DailyBriefEmailItem {
  title: string;
  url: string;
  category: RadarCategory;
  evidence: EvidenceLevel;
  summary: string;
}

interface DailyBriefEmailRecommendation {
  title: string;
  rationale: string;
}

export interface DailyBriefEmailIssue {
  date: string;
  headline: string;
  summary: string;
  items: DailyBriefEmailItem[];
  recommendations: DailyBriefEmailRecommendation[];
}

interface BriefEmailCopy {
  greeting: string;
  topHeading: string;
  recommendationsHeading: string;
  cta: string;
  /** `{{SettingsUrl}}` is the manage-in-settings link. */
  footer: string;
  evidence: Record<EvidenceLevel, string>;
  categories: Record<RadarCategory, string>;
}

const COPY: Record<EmailLocale, BriefEmailCopy> = {
  en: {
    greeting: 'Hi {{RecipientName}},',
    topHeading: 'Top discoveries today',
    recommendationsHeading: 'What we could try',
    cta: 'Read the full brief',
    footer: 'This is the Daily AI Brief, sent once a day. To stop it, use the unsubscribe link below or <a href="{{SettingsUrl}}" style="color:#64748b">manage it in your settings</a>.',
    evidence: { verified: 'Verified', claim: 'Claim', unknown: 'Unconfirmed' },
    categories: {
      'llm-innovation': 'LLM innovation', 'local-inference': 'Local inference', 'agentic-ai': 'Agentic AI',
      'ai-memory': 'AI memory', 'ai-training': 'AI training', 'runtime-innovation': 'Runtime innovation',
      'agi-si': 'AGI / SI', 'cost-optimization': 'Cost optimization', 'ai-security': 'AI security', benchmarks: 'Benchmarks',
      general: 'Other',
    },
  },
  zh: {
    greeting: '{{RecipientName}}，你好：',
    topHeading: '今日重点发现',
    recommendationsHeading: '我们可以尝试的方向',
    cta: '阅读完整简报',
    footer: '这是每天发送一次的“每日 AI 简报”。如需停止接收，请使用下方的退订链接，或<a href="{{SettingsUrl}}" style="color:#64748b">在设置中管理</a>。',
    evidence: { verified: '已验证', claim: '未经验证的声明', unknown: '未确认' },
    categories: {
      'llm-innovation': '大模型创新', 'local-inference': '本地推理', 'agentic-ai': '智能体 AI',
      'ai-memory': 'AI 记忆', 'ai-training': 'AI 训练', 'runtime-innovation': '运行时创新',
      'agi-si': 'AGI / 超级智能', 'cost-optimization': '成本优化', 'ai-security': 'AI 安全', benchmarks: '基准测试',
      general: '其他',
    },
  },
  es: {
    greeting: 'Hola {{RecipientName}}:',
    topHeading: 'Los principales hallazgos de hoy',
    recommendationsHeading: 'Qué podríamos probar',
    cta: 'Leer el resumen completo',
    footer: 'Este es el Daily AI Brief, que se envía una vez al día. Para dejar de recibirlo, usa el enlace para darte de baja o <a href="{{SettingsUrl}}" style="color:#64748b">gestiónalo en tus ajustes</a>.',
    evidence: { verified: 'Verificado', claim: 'Afirmación', unknown: 'Sin confirmar' },
    categories: {
      'llm-innovation': 'Innovación en LLM', 'local-inference': 'Inferencia local', 'agentic-ai': 'IA agéntica',
      'ai-memory': 'Memoria de IA', 'ai-training': 'Entrenamiento de IA', 'runtime-innovation': 'Innovación en runtimes',
      'agi-si': 'AGI / SI', 'cost-optimization': 'Optimización de costes', 'ai-security': 'Seguridad de IA', benchmarks: 'Benchmarks',
      general: 'Otros',
    },
  },
  fr: {
    greeting: 'Bonjour {{RecipientName}},',
    topHeading: 'Les principales découvertes du jour',
    recommendationsHeading: 'Ce que nous pourrions essayer',
    cta: 'Lire le récapitulatif complet',
    footer: 'Voici le Daily AI Brief, envoyé une fois par jour. Pour ne plus le recevoir, utilisez le lien de désabonnement ci-dessous ou <a href="{{SettingsUrl}}" style="color:#64748b">gérez-le dans vos paramètres</a>.',
    evidence: { verified: 'Vérifié', claim: 'Affirmation', unknown: 'Non confirmé' },
    categories: {
      'llm-innovation': 'Innovation LLM', 'local-inference': 'Inférence locale', 'agentic-ai': 'IA agentique',
      'ai-memory': 'Mémoire de l’IA', 'ai-training': 'Entraînement de l’IA', 'runtime-innovation': 'Innovation des runtimes',
      'agi-si': 'AGI / SI', 'cost-optimization': 'Optimisation des coûts', 'ai-security': 'Sécurité de l’IA', benchmarks: 'Benchmarks',
      general: 'Autres',
    },
  },
  de: {
    greeting: 'Hallo {{RecipientName}},',
    topHeading: 'Die wichtigsten Entdeckungen von heute',
    recommendationsHeading: 'Was wir ausprobieren könnten',
    cta: 'Den ganzen Brief lesen',
    footer: 'Das ist der Daily AI Brief, der einmal täglich verschickt wird. Zum Abbestellen nutze den Abmeldelink unten oder <a href="{{SettingsUrl}}" style="color:#64748b">verwalte ihn in deinen Einstellungen</a>.',
    evidence: { verified: 'Verifiziert', claim: 'Behauptung', unknown: 'Unbestätigt' },
    categories: {
      'llm-innovation': 'LLM-Innovation', 'local-inference': 'Lokale Inferenz', 'agentic-ai': 'Agentische KI',
      'ai-memory': 'KI-Gedächtnis', 'ai-training': 'KI-Training', 'runtime-innovation': 'Runtime-Innovation',
      'agi-si': 'AGI / SI', 'cost-optimization': 'Kostenoptimierung', 'ai-security': 'KI-Sicherheit', benchmarks: 'Benchmarks',
      general: 'Sonstiges',
    },
  },
};

const EVIDENCE_STYLE: Record<EvidenceLevel, string> = {
  verified: 'background:#ecfdf5;color:#047857;',
  claim: 'background:#fffbeb;color:#b45309;',
  unknown: 'background:#f1f5f9;color:#475569;',
};

/** Only http(s) URLs become links: an LLM-written or feed-supplied URL never reaches an href unchecked. */
function safeHref(url: string): string {
  return /^https?:\/\//i.test(url) ? escapeHtml(url) : '#';
}

function itemBlock(item: DailyBriefEmailItem, copy: BriefEmailCopy): string {
  const badge = `<span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:0.4px;`
    + `text-transform:uppercase;border-radius:9999px;padding:2px 10px;${EVIDENCE_STYLE[item.evidence]}">`
    + `${copy.evidence[item.evidence]}</span>`;
  return `
      <div style="margin:0 0 18px;padding:0 0 14px;border-bottom:1px solid #e2e8f0">
        <p style="margin:0 0 4px;font-size:12px;color:#64748b">${copy.categories[item.category]} &nbsp;${badge}</p>
        <p style="margin:0 0 6px;font-size:16px;font-weight:700"><a href="${safeHref(item.url)}" style="color:#4338ca;text-decoration:none">${escapeHtml(item.title)}</a></p>
        <p style="margin:0;color:#334155">${escapeHtml(item.summary)}</p>
      </div>`;
}

function recommendationBlock(rank: number, rec: DailyBriefEmailRecommendation): string {
  return `
      <div style="margin:0 0 12px">
        <p style="margin:0 0 2px;font-weight:700;color:#0f172a">${rank}. ${escapeHtml(rec.title)}</p>
        <p style="margin:0;color:#334155">${escapeHtml(rec.rationale)}</p>
      </div>`;
}

export async function sendDailyBriefEmail(
  env: EmailEnv,
  to: string,
  name: string | null,
  issue: DailyBriefEmailIssue,
  appBaseUrl: string,
  unsubscribeUrl: string,
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  const copy = COPY[locale] ?? COPY[DEFAULT_EMAIL_LOCALE];
  const items = issue.items.slice(0, BRIEF_EMAIL_ITEM_LIMIT).map((item) => itemBlock(item, copy)).join('');
  const recommendations = issue.recommendations
    .slice(0, 3)
    .map((rec, index) => recommendationBlock(index + 1, rec))
    .join('');

  const body = p(copy.greeting)
    + p(escapeHtml(issue.summary))
    + `<p style="margin:0 0 12px;font-size:17px;font-weight:700;color:#0f172a">${copy.topHeading}</p>`
    + items
    + (recommendations ? `<p style="margin:8px 0 12px;font-size:17px;font-weight:700;color:#0f172a">${copy.recommendationsHeading}</p>${recommendations}` : '')
    + cta('{{IssueUrl}}', copy.cta)
    + p(copy.footer, MUTED);

  await deliver(env, {
    to,
    // A header, not HTML: `deliver` fills only the body, so the headline goes in unescaped.
    subject: `${BRIEF_SUBJECT_PREFIX} — ${issue.headline}`,
    body,
    locale,
    copy: emailCopy(locale),
    vars: {
      RecipientName: name || to,
      IssueUrl: `${appBaseUrl}${BRIEF_PATHS.issue(issue.date)}`,
      SettingsUrl: `${appBaseUrl}/settings`,
    },
    unsubscribeUrl,
  });
}
