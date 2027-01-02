import type { MouseEvent } from 'react';
import type { ReferenceChromeSection } from '@/lib/referenceChrome';

/** Scrolls the panel to a section: no navigation, and nothing behind the panel moves. */
function scrollTo(event: MouseEvent<HTMLAnchorElement>, id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  event.preventDefault();
  target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/**
 * The index beside a long page that is open in the World's panel (§11.4.5): the sections the page itself publishes
 * (`lib/referenceChrome`), already in the person's language. Where a page shows one section at a time (`onSelect`) its index is a
 * choice, drawn as buttons; else it is a list of anchors into the page.
 */
export function ReferenceIndex({ sections, label, activeId, onSelect }: {
  sections: readonly ReferenceChromeSection[];
  label: string;
  /** The section on show, where there is a choice. */
  activeId?: string | undefined;
  onSelect?: ((id: string) => void) | undefined;
}) {
  return (
    <nav className="ref-index" aria-label={label}>
      {sections.map(({ id, label: name }) => (onSelect
        ? <button key={id} type="button" className="ref-index__item" aria-current={id === activeId ? 'true' : undefined} onClick={() => onSelect(id)}>{name}</button>
        : <a key={id} href={`#${id}`} className="ref-index__item" onClick={(event) => scrollTo(event, id)}>{name}</a>))}
    </nav>
  );
}
