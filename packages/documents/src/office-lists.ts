import { replaceElements } from "./office-math";

/**
 * Word keeps the "3." of a numbered problem outside the text, so a reader that
 * only takes the text loses it, and "help with problem 3" finds nothing. This
 * writes each number into its paragraph, counting the way Word does.
 */
type Level = { start: number; decimal: boolean };
type List = { counter: string; levels: Map<number, Level>; restarts: Map<number, number> };

const attribute = (xml: string, tag: string): string | null => xml.match(new RegExp(`<${tag}(?:\\s[^>]*?)?\\sw:val\\s*=\\s*"([^"]*)"`))?.[1] ?? null;
const elements = (xml: string, name: string): string[] => {
  const found: string[] = [];
  replaceElements(xml, name, (element) => (found.push(element), element));
  return found;
};

function readLists(numbering: string): Map<string, List> {
  const designs = new Map<string, Map<number, Level>>();
  for (const design of elements(numbering, "w:abstractNum")) {
    const levels = new Map<number, Level>();
    for (const level of elements(design, "w:lvl")) {
      const at = Number(level.match(/\sw:ilvl="(\d+)"/)?.[1]);
      // "%1." and "%1)" are problem numbers. "Unit %1" and "%1.%2" are left to the headings they belong to.
      const decimal = attribute(level, "w:numFmt") === "decimal" && new RegExp(`^\\(?%${at + 1}[.):]?$`).test(attribute(level, "w:lvlText") ?? "");
      levels.set(at, { start: Number(attribute(level, "w:start") ?? 1), decimal });
    }
    designs.set(design.match(/\sw:abstractNumId="(\d+)"/)?.[1] ?? "", levels);
  }
  const lists = new Map<string, List>();
  for (const list of elements(numbering, "w:num")) {
    const design = attribute(list, "w:abstractNumId") ?? "";
    const restarts = new Map(
      elements(list, "w:lvlOverride").flatMap((override) => {
        const start = attribute(override, "w:startOverride");
        return start === null ? [] : [[Number(override.match(/\sw:ilvl="(\d+)"/)?.[1]), Number(start)] as const];
      })
    );
    lists.set(list.match(/\sw:numId="(\d+)"/)?.[1] ?? "", { counter: design, levels: designs.get(design) ?? new Map(), restarts });
  }
  return lists;
}

export function writeWordNumbers(document: string, numbering: string, styles: string): string {
  const lists = readLists(numbering);
  const byStyle = new Map(elements(styles, "w:style").map((style) => [style.match(/\sw:styleId="([^"]*)"/)?.[1] ?? "", elements(style, "w:numPr")[0]]));
  const counts = new Map<string, number[]>();
  const started = new Set<string>();

  return replaceElements(document, "w:p", (paragraph) => {
    const properties = elements(paragraph, "w:pPr")[0];
    if (!properties) return paragraph;
    const own = elements(properties, "w:numPr")[0];
    const applied = own ?? byStyle.get(attribute(properties, "w:pStyle") ?? "");
    const id = applied && attribute(applied, "w:numId");
    const list = id ? lists.get(id) : undefined;
    if (!list) return paragraph;

    const at = Number(attribute(applied!, "w:ilvl") ?? 0);
    const level = list.levels.get(at);
    const count = counts.get(list.counter) ?? [];
    counts.set(list.counter, count);
    const restart = started.has(`${id}:${at}`) ? undefined : list.restarts.get(at);
    started.add(`${id}:${at}`);
    count[at] = restart ?? (count[at] === undefined ? (level?.start ?? 1) : count[at]! + 1);
    count.length = at + 1;
    if (!level?.decimal) return paragraph;

    // List 0 means "not in a list", so the number is not turned back into a bullet.
    const none = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>';
    const kept = own ? properties.replace(own, none) : properties.replace("</w:pPr>", `${none}</w:pPr>`);
    return paragraph.replace(properties, () => `${kept}<w:r><w:t xml:space="preserve">${count[at]}. </w:t></w:r>`);
  });
}

/** A raised number or letter after a letter, number or parenthesis is a power. After a word it is a footnote. */
export function writePower(before: string, raised: string): string {
  const power = /^(?:\d{1,3}|\p{L})$/u.test(raised.trim()) && /(?:^|[^\p{L}])\p{L}$|\d$|\)$/u.test(before);
  return power ? `^${raised.trim()}` : raised;
}
