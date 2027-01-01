import { isValidElement, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { iconDef, iconName, type IconName } from '../icons';

export type { IconName };

export type IconProps = {
  name?: IconName;
  /** A name, a legacy emoji/glyph (translated through the registry), or ready-made artwork (rendered as is). */
  source?: ReactNode;
  /** CSS pixels or any CSS length. `null` leaves the size to the stylesheet (a rail slot sizes its own glyphs). */
  size?: number | string | null;
} & Omit<SVGProps<SVGSVGElement>, 'name'>;

/**
 * Each drawing's markup object, made once. React writes `innerHTML` again whenever this object is a new one, which replaces the
 * drawing's nodes: a button that renders between press and release (its focus does that) lost the node the press began on, and
 * the browser then sends no click.
 */
const MARKUP = new Map<string, { __html: string }>();

function markupOf(body: string): { __html: string } {
  const made = MARKUP.get(body) ?? { __html: body };
  MARKUP.set(body, made);
  return made;
}

/** The ONE `<Icon>`: draws any registry entry, theme-aware through `currentColor`. */
export function Icon({ name, source, size = 20, ...props }: IconProps) {
  if (isValidElement(source)) return <span className="ui-icon ui-icon--custom" aria-hidden="true">{source}</span>;
  const resolved = name ?? iconName(typeof source === 'string' ? source : '');
  const def = iconDef(resolved) ?? iconDef('apps');
  if (!def) return null;
  const sized = size === null ? {} : { width: size, height: size };
  return (
    <svg
      viewBox={def.viewBox}
      {...sized}
      fill="none"
      {...(def.line ? { stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const } : {})}
      aria-hidden="true"
      focusable="false"
      className="ui-icon"
      {...props}
      dangerouslySetInnerHTML={markupOf(def.body)}
    />
  );
}

/**
 * A component for ONE registry entry, for call sites that take a component (a command table's `Icon: ComponentType`)
 * and draw into a slot the stylesheet sizes: no width/height and no `ui-icon` class, exactly as the bare per-feature
 * SVGs it replaces were drawn.
 */
export function iconComponent(name: IconName): ComponentType {
  const Named = () => <Icon name={name} size={null} className={undefined} />;
  Named.displayName = `Icon(${name})`;
  return Named;
}
