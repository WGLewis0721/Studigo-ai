/**
 * Writes Word and PowerPoint equation objects as plain text.
 *
 * Neither text extractor reads them: an equation built with the equation
 * editor simply vanishes from the page. This runs on the document's XML first,
 * and swaps each equation for the text a student would type.
 */
type Element = { name: string; value: string | null; children: Element[]; text: string };
type Piece = { text: string; fraction: boolean };

const TOKEN = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;

const decode = (text: string) =>
  text.replace(/&#x([0-9a-f]{1,6});/gi, (_all, hex: string) => String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)))
    .replace(/&#(\d{1,7});/g, (_all, code: string) => String.fromCodePoint(Math.min(Number(code), 0x10ffff)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const encode = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function parse(xml: string): Element {
  const root: Element = { name: "", value: null, children: [], text: "" };
  const open = [root];
  for (const [, closing, name, attributes, selfClosing, text] of xml.matchAll(TOKEN)) {
    const parent = open.at(-1)!;
    if (text !== undefined) {
      if (parent.name === "m:t") parent.text += decode(text);
    } else if (closing) {
      if (open.length > 1 && parent.name === name) open.pop();
    } else {
      const value = attributes?.match(/\bm:val\s*=\s*"([^"]*)"/)?.[1];
      const element: Element = { name: name!, value: value === undefined ? null : decode(value), children: [], text: "" };
      parent.children.push(element);
      if (!selfClosing) open.push(element);
    }
  }
  return root;
}

const child = (element: Element, name: string) => element.children.find((item) => item.name === name);
const simple = (text: string) => /^(?:\d+(?:\.\d+)?|\p{L})$/u.test(text);
const group = (text: string, plain: boolean) => (plain ? text : `(${text})`);

function pieces(element: Element | undefined): Piece[] {
  if (!element) return [];
  switch (element.name) {
    case "m:t":
      return [{ text: element.text, fraction: false }];
    case "m:f": {
      const top = write(child(element, "m:num"));
      const bottom = write(child(element, "m:den"));
      return [{ text: `${group(top, /^(?:\d+(?:\.\d+)?)?\p{L}?$/u.test(top))}/${group(bottom, simple(bottom))}`, fraction: true }];
    }
    case "m:sSup": {
      const power = write(child(element, "m:sup"));
      const base = pieces(child(element, "m:e"));
      const text = joinPieces(base);
      return [{ text: `${group(text, base.length < 2 && !base[0]?.fraction)}^${group(power, simple(power))}`, fraction: false }];
    }
    case "m:rad": {
      const degree = write(child(element, "m:deg"));
      return [{ text: `${degree && degree !== "2" ? `${degree}√` : "√"}(${write(child(element, "m:e"))})`, fraction: false }];
    }
    case "m:d": {
      const settings = child(element, "m:dPr");
      const begin = settings && child(settings, "m:begChr")?.value;
      const end = settings && child(settings, "m:endChr")?.value;
      const inside = element.children.filter((item) => item.name === "m:e").map(write).join(", ");
      return [{ text: `${begin ?? "("}${inside}${end ?? ")"}`, fraction: false }];
    }
    default:
      return element.name.endsWith("Pr") ? [] : element.children.flatMap(pieces);
  }
}

/** `2 1/3` is a mixed number. A fraction that multiplies its neighbour needs parentheses. */
function joinPieces(all: Piece[]): string {
  const list = all.filter((piece) => piece.text !== "");
  return list.reduce((line, piece, index) => {
    if (!piece.fraction) return line + piece.text;
    const after = list[index + 1];
    const mixed = /(?:^|[^\p{L}\d.)])\d+\s*$/u.test(line) && /^\d+\/\d+$/.test(piece.text);
    const multiplies = (!mixed && /[\p{L}\d)]$/u.test(line)) || (after !== undefined && (after.fraction || /^[\p{L}\d(]/u.test(after.text)));
    return line + (mixed ? `${/\s$/.test(line) ? "" : " "}${piece.text}` : group(piece.text, !multiplies));
  }, "");
}

function write(element: Element | undefined): string {
  return joinPieces(pieces(element)).trim();
}

/** Rewrites each `<name>…</name>` in one pass. An element that never closes ends the search. */
export function replaceElements(xml: string, name: string, change: (element: string) => string): string {
  const opening = new RegExp(`<${name}(?=[\\s>])`, "g");
  const closing = `</${name}>`;
  let result = "";
  let at = 0;
  for (let match = opening.exec(xml); match; match = opening.exec(xml)) {
    const end = xml.indexOf(closing, match.index);
    if (end < 0) break;
    result += xml.slice(at, match.index) + change(xml.slice(match.index, end + closing.length));
    at = opening.lastIndex = end + closing.length;
  }
  return result + xml.slice(at);
}

/** Replaces every equation object in the XML with a text run made by `run`. */
export function writeOfficeMath(xml: string, run: (escapedText: string) => string): string {
  if (!xml.includes("<m:oMath")) return xml;
  return replaceElements(xml.replace(/<\/?m:oMathPara(?:\s[^>]*)?>/g, ""), "m:oMath", (equation) => run(encode(write(parse(equation)))));
}
