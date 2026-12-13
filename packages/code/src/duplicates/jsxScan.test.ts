import { describe, expect, it } from "vitest";
import { scanJsx } from "./jsxScan.js";
import { normalizeSnippet as normalizeTokens } from "./testParse.js";
import { rawTokens } from "./tokens.js";

/** The words of `src` flagged as markup. */
const literalWords = (src: string): string[] => {
  const raws = rawTokens(src);
  const { literal } = scanJsx(raws);
  return raws.filter((_, i) => literal[i]);
};

describe("scanJsx", () => {
  it("regression: tag and attribute names are literal, attribute values are not", () => {
    expect(literalWords("return <div className={c} />;")).toEqual(["div", "className"]);
  });

  it("regression: a nested element in an attribute value does not end the outer tag", () => {
    expect(literalWords("return <A icon={<I />} label={t} />;")).toEqual(["A", "icon", "I", "label"]);
  });

  it("regression: member and namespaced tag names are literal", () => {
    expect(literalWords("return <Ctx.Provider value={v}></Ctx.Provider>;")).toEqual(["Ctx", "Provider", "value", "Ctx", "Provider"]);
    expect(literalWords("return <svg:rect id={x} />;")).toEqual(["svg", "rect", "id"]);
  });

  it("regression: a spread attribute first does not end the tag", () => {
    expect(literalWords("return <div {...p} id={x} />;")).toEqual(["div", "id"]);
  });

  it("regression: inside children, text is literal and every `<` + word opens a tag", () => {
    expect(literalWords("return <p>Save <b>now</b></p>;")).toEqual(["p", "Save", "b", "now", "b", "p"]);
    expect(literalWords("return <><a /></>;")).toEqual(["a"]);
  });

  it("regression: a child expression container is flagged and its words are not markup", () => {
    const raws = rawTokens("return <p>{items.map((i) => <li>{i}</li>)}</p>;");
    const { literal, container } = scanJsx(raws);
    expect(raws.filter((_, i) => container[i])).toEqual(["{", "{"]);
    expect(raws.filter((_, i) => literal[i])).toEqual(["p", "li", "li", "p"]);
  });

  it("regression: a generic arrow or a comparison is not an element", () => {
    expect(literalWords("const f = <T,>(x: T) => x;")).toEqual([]);
    expect(literalWords("const f = <T extends K>(x: T) => x;")).toEqual([]);
    expect(literalWords("const o = <T>a; return b < c;")).toEqual([]);
    expect(literalWords("return a < b;")).toEqual([]);
  });

  it("regression: `<T>(` is a generic arrow only when its `)` is followed by `=>` or `:`", () => {
    expect(literalWords("const f = <T>(x: T) => x;")).toEqual([]);
    expect(literalWords("const f = <T>(x: T): T => x;")).toEqual([]);
    expect(literalWords("return <p>(Hello)</p>;")).toEqual(["p", "p"]);
    expect(literalWords("return <p>(Hello) <a href={u}/></p>;")).toEqual(["p", "a", "href", "p"]);
    const a = "return <p>(Hello) <a href={u}/></p>;";
    const b = "return <p>(Hello) <a src={u}/></p>;";
    expect(normalizeTokens(a)).not.toEqual(normalizeTokens(b));
  });

  it("regression: an element after yield, await, throw, case, default or else is markup", () => {
    expect(normalizeTokens("yield <A x/>;")).not.toEqual(normalizeTokens("yield <B x/>;"));
    for (const kw of ["await", "throw", "else", "default"]) {
      expect(literalWords(`${kw} <A x/>;`)).toEqual(["A", "x"]);
    }
    expect(literalWords("case <A x/>:")).toEqual(["A", "x"]);
  });
});
