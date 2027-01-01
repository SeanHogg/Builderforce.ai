/**
 * The element helpers the view's modules share. Text only ever goes in through text nodes (`textContent` semantics):
 * summaries rest on untrusted source content, so nothing here parses markup.
 */

export type Children = Array<Node | string | false | undefined>;

/**
 * The few line icons the controls draw, as path data on a 24-unit box. The same drawings as the design system's registry
 * (`design-system/src/icons/lineIcons.ts`; `actionIcons.test.ts` holds them equal), kept here as data because this view
 * ships inside the launcher plugin, which has a size budget the whole registry does not fit.
 */
export const ACTION_ICONS = {
  "arrow-up": "M12 19V5M5 12l7-7 7 7",
  "arrow-up-right": "M7 17 17 7M9 7h8v8",
  check: "m5 12 4 4L19 6",
  close: "m6 6 12 12M18 6 6 18",
  play: "m8 5 11 7-11 7V5Z",
} as const;
export type ActionIcon = keyof typeof ACTION_ICONS;

const SVG = "http://www.w3.org/2000/svg";

export interface Dom {
  el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, children?: Children, attrs?: Record<string, string>): HTMLElementTagNameMap[K];
  /** A column header cell (`scope="col"`): the one every table of the view uses. */
  th(text: string): HTMLTableCellElement;
  /**
   * The view's ONE action button: an icon, with its text shown on hover and keyboard focus. The label is always in the
   * DOM (hidden visually, never removed), so it is the accessible name, and it is the tooltip too.
   */
  action(icon: ActionIcon, className: string, label: string, attrs?: Record<string, string>): HTMLButtonElement;
}

export function makeDom(doc: Document): Dom {
  const append = (node: Element, children: Children) => {
    for (const child of children) if (child !== false && child !== undefined) node.append(typeof child === "string" ? doc.createTextNode(child) : child);
  };
  const svg = (tag: "svg" | "path", attrs: Record<string, string>) => {
    const node = doc.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const dom: Dom = {
    el(tag, className, children = [], attrs = {}) {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      append(node, children);
      return node;
    },
    th: (text) => dom.el("th", undefined, [text], { scope: "col" }),
    action(icon, className, label, attrs = {}) {
      const drawing = svg("svg", { class: "bfw-icon", viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false" });
      drawing.append(svg("path", { d: ACTION_ICONS[icon] }));
      return dom.el("button", `bfw-button ${className}`.trim(), [drawing, dom.el("span", "bfw-button-label", [label])], { type: "button", title: label, ...attrs });
    },
  };
  return dom;
}
