/**
 * The element helpers the view's modules share. Text only ever goes in through text nodes (`textContent` semantics):
 * summaries rest on untrusted source content, so nothing here parses markup.
 */
const SVG = "http://www.w3.org/2000/svg";

export type Children = Array<Node | string | false | undefined>;

export interface Dom {
  el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, children?: Children, attrs?: Record<string, string>): HTMLElementTagNameMap[K];
  svg(tag: string, attrs?: Record<string, string | number>, children?: Children): SVGElement;
  /** A column header cell (`scope="col"`): the one every table of the view uses. */
  th(text: string): HTMLTableCellElement;
}

export function makeDom(doc: Document): Dom {
  const append = (node: Element, children: Children) => {
    for (const child of children) if (child !== false && child !== undefined) node.append(typeof child === "string" ? doc.createTextNode(child) : child);
  };
  const dom: Dom = {
    el(tag, className, children = [], attrs = {}) {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      append(node, children);
      return node;
    },
    svg(tag, attrs = {}, children = []) {
      const node = doc.createElementNS(SVG, tag) as SVGElement;
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
      append(node, children);
      return node;
    },
    th: (text) => dom.el("th", undefined, [text], { scope: "col" }),
  };
  return dom;
}
