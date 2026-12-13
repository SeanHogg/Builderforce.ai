import { iconDef, type IconName } from './registry';

/**
 * Legacy icon values are data, not presentation. Keeping the translation here
 * lets existing API/config contracts remain stable while every product surface
 * renders the same theme-aware SVG language. Unknown values intentionally fall
 * back to `apps`; they never fall back to an OS-dependent emoji glyph.
 */
export const LEGACY_ICON: Record<string, IconName> = {
  '🏠': 'home', '⌂': 'home', '✦': 'sparkles', '✨': 'sparkles', '🚀': 'sparkles',
  '📁': 'folder', '🗂': 'folder', '🗂️': 'folder', '▦': 'project', '▥': 'project', '▤': 'document',
  '□': 'template', '◇': 'apps', '◆': 'apps', '▣': 'apps', '🧩': 'apps', '⌗': 'apps',
  '✓': 'check', '✅': 'check', '●': 'activity', '!': 'warning', '🚧': 'warning',
  'ℹ': 'info', '⚠': 'warning', '✕': 'close', '+': 'plus',
  '★': 'sparkles', '↑': 'arrow-up-right', '📥': 'document',
  '⚡': 'automation', '👀': 'search', '👁': 'search', '👁️': 'search', '📦': 'apps',
  '🔬': 'search', '🧬': 'brain', '🤖': 'brain', '🐍': 'code', '🎓': 'knowledge',
  '🏪': 'apps', '▶': 'play', '⭐': 'sparkles', '🛒': 'cart',
  '♥': 'heart', '❤️': 'heart', '🤍': 'heart', '♡': 'heart', '👍': 'check', '👎': 'close',
  '📎': 'attachment', '🎤': 'mic', '📷': 'camera', '🖥': 'monitor', '🗑': 'trash',
  '💡': 'info', '🚫': 'close', '⛔': 'close', '❌': 'close', '⏳': 'clock',
  '⏸️': 'pause', '⏹': 'close', '🔊': 'volume', '👋': 'people', '⚑': 'flag',
  '🚩': 'flag', '📡': 'activity', '🕑': 'clock', '🎉': 'sparkles', '🔄': 'workflow',
  '⬇️': 'download', '⬇': 'download',
  '☆': 'sparkles', '✔': 'check', '✖': 'close', '×': 'close',
  '◀': 'chevron-left', '◻': 'template', '☷': 'menu',
  '👤': 'person', '👥': 'people', '🧑‍🤝‍🧑': 'people', '🤝': 'people', '🧑‍🏭': 'people',
  '💼': 'briefcase', '🎭': 'person', '🕵️': 'person',
  '📈': 'insights', '📊': 'insights', '↗': 'arrow-up-right',
  '🎯': 'target', '🧭': 'target', '🗺': 'target', '🗺️': 'target',
  '📣': 'megaphone', '📢': 'megaphone',
  '🐞': 'quality', '🧪': 'quality', '🩺': 'activity', '🚨': 'alert', '🔔': 'alert',
  '📖': 'knowledge', '📚': 'knowledge', '🧠': 'brain', '🌱': 'brain',
  '⚙': 'settings', '⚙️': 'settings', '🛠': 'tools', '🛠️': 'tools', '🔧': 'tools',
  '🛡': 'shield', '🛡️': 'shield', '🔒': 'lock', '🔐': 'lock',
  '🔑': 'key', '🎟': 'key', '💳': 'billing', '％': 'billing', '🧮': 'billing',
  '📄': 'document', '📋': 'document', '📝': 'edit', '✎': 'edit', '✏️': 'edit',
  '✉️': 'mail', '📬': 'mail', '💬': 'message', '🌐': 'workspace', '🏢': 'workspace',
  '🔗': 'link', '🔌': 'link', '🔀': 'workflow', '🔁': 'workflow', '🕸️': 'workflow',
  '⏱': 'clock', '⏱️': 'clock', '📅': 'calendar', '🗓': 'calendar',
  '🎬': 'video', '📹': 'video', '🎙': 'video', '🎙️': 'video', '📱': 'mobile',
  '🖥️': 'monitor', '💻': 'monitor', '🖼': 'image', '🎨': 'image', '📌': 'apps',
  '🔎': 'search', '⌕': 'search', '＋': 'plus', '◧': 'apps', '◎': 'activity', '◌': 'activity',
  dashboard: 'home', seat: 'target', create: 'sparkles', challenges: 'target', projects: 'project',
  workforce: 'people', insights: 'insights', growth: 'growth', quality: 'quality', reliability: 'alert',
  knowledge: 'knowledge', settings: 'settings', admin: 'admin', sales: 'insights', 'sales-admin': 'admin',
  'freelancer-dashboard': 'home', 'freelancer-profile': 'person', 'freelancer-gigs': 'search',
  'freelancer-workspace': 'tools', 'freelancer-timecard': 'clock',
  // The rest of the rail. the nav rail resolves a row by its GROUP ID, and an id
  // with no entry here and no same-named path falls through to `apps` — so
  // thirteen destinations, Investors and Finance among them, all drew the same
  // four-square glyph and the rail read as one undifferentiated block. The rows
  // a founder is sold on were the ones with no icon of their own.
  inbox: 'mail', finance: 'billing', revenue: 'arrow-up-right', learning: 'brain',
  hiring: 'person', career: 'document', investor: 'briefcase', governance: 'shield',
  support: 'message', embedded: 'code', marketplace: 'apps', developers: 'tools',
  disputes: 'flag',
};

/**
 * U+FE0E / U+FE0F are presentation selectors: `✉` and `✉️` are the same glyph to
 * a reader and two different strings to a `Record`. That is why the map above
 * grew pairs — `⚙`/`⚙️`, `🛠`/`🛠️`, `🗺`/`🗺️` — one per time somebody hit it, and
 * why the Inbox rail's `✉` fell through the `'✉️'` entry to the fallback and
 * rendered a grid of squares on its marketing page. Normalizing the KEYS as well
 * as the lookup retires the whole class rather than adding a twelfth pair.
 */
const stripPresentationSelectors = (value: string): string => value.replace(/[\uFE0E\uFE0F]/g, '');

const ICON_BY_SOURCE: Record<string, IconName> = Object.fromEntries(
  Object.entries(LEGACY_ICON).map(([source, name]) => [stripPresentationSelectors(source), name]),
);

export function iconName(source: string): IconName {
  const key = stripPresentationSelectors(source);
  return ICON_BY_SOURCE[key] ?? (iconDef(key) ? key as IconName : 'apps');
}
