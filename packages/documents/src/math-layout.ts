/**
 * Rebuilds printed fractions and exponents from where they sit on a PDF page.
 *
 * A PDF stores "3x over 2" as two separate bits of text and a line. Read in
 * order, `2(x − 3) + 4 = 3x/2 − 1` comes out as `2(x − 3) + 4 = 3x` and a stray
 * `2 − 1`: a different equation that can still be solved. This file puts the
 * pieces back together, and leaves every page without such math untouched.
 */
export type TextItem = { str: string; x: number; y: number; width: number; height: number; hasEOL: boolean };
/** A thin horizontal or vertical stroke, in page units. */
export type Rule = { x0: number; x1: number; y0: number; y1: number };

type Run = {
  text: string;
  x0: number;
  x1: number;
  /** The baseline. */
  y: number;
  height: number;
  /** Positions of the source items, so the rebuilt line can take their place. */
  from: number[];
  kind: "text" | "fraction";
};

const WORD = /\p{L}{3,}/u;
const PLAIN_TOP = /^(?:\d+(?:\.\d+)?)?\p{L}?$/u;
const PLAIN_BOTTOM = /^(?:\d+(?:\.\d+)?|\p{L})$/u;
/** The bar sits this far above the baseline of the line it belongs to, as a share of the text height. */
const BAR_RISE = 0.3;

const overlaps = (a: { x0: number; x1: number }, b: { x0: number; x1: number }) => a.x0 < b.x1 && b.x0 < a.x1;

function toRuns(items: TextItem[]): Run[] {
  return items.flatMap((item, index) => {
    const text = item.str.trim();
    if (!text) return [];
    const perCharacter = item.width / item.str.length;
    const lead = item.str.length - item.str.trimStart().length;
    const x0 = item.x + lead * perCharacter;
    return [{ text, x0, x1: x0 + text.length * perCharacter, y: item.y, height: item.height, from: [index], kind: "text" as const }];
  });
}

/** Joins neighbours on one line, with a space wherever the page leaves a gap. */
function join(runs: Run[]): string {
  return [...runs]
    .sort((a, b) => a.x0 - b.x0)
    .reduce((line, run, index, all) => {
      const before = all[index - 1];
      if (!before) return run.text;
      const gap = run.x0 - before.x1;
      const size = Math.min(run.height, before.height);
      if (run.kind === "fraction" || before.kind === "fraction") return line + besideFraction(before, run, gap > size * 0.12);
      // A second column that starts its own numbered problem gets its own line.
      if (gap > size * 3 && /^\d{1,3}[.)]/.test(run.text)) return `${line}\n${run.text}`;
      return line + (gap > size * 0.12 ? " " : "") + run.text;
    }, "");
}

/** `2 1/3` is a mixed number. `x` beside a fraction multiplies it, so the fraction needs parentheses. */
function besideFraction(before: Run, run: Run, gap: boolean): string {
  if (run.kind === "fraction") {
    const mixed = /(?:^|[^\p{L}\d.)])\d+$/u.test(` ${before.text}`) && /^\d+\/\d+$/.test(run.text) && !/^\d{1,3}[.)]$/.test(before.text);
    if (before.kind === "text" && mixed) return ` ${run.text}`;
    if (before.kind === "fraction" || /[\p{L}\d)]$/u.test(before.text)) return wrap(run.text);
    return (gap ? " " : "") + run.text;
  }
  // The fraction is already written. Close it off if something multiplies it.
  return (gap || /^[^\p{L}\d(]/u.test(run.text) ? (gap ? " " : "") : "*") + run.text;
}

const wrap = (text: string) => `(${text})`;
const part = (text: string, plain: RegExp) => (plain.test(text) ? text : wrap(text));

function raiseExponents(runs: Run[], bars: Rule[]): { runs: Run[]; changed: Run[] } {
  // In "2 1/3" the small raised 1 belongs to the bar under it, not to the 2.
  const ownedByBar = (run: Run, base: Run) => bars.some((bar) => overlaps(run, bar) && !overlaps(base, bar) && Math.abs(run.y - bar.y0) < run.height * 1.7);
  const changed: Run[] = [];
  const used = new Set<Run>();
  const result = runs.map((run) => {
    if (used.has(run)) return run;
    const exponent = runs.find(
      (other) =>
        other !== run &&
        !used.has(other) &&
        other.height < run.height * 0.85 &&
        other.y - run.y > run.height * 0.2 &&
        other.y - run.y < run.height * 0.8 &&
        other.x0 - run.x1 > -run.height * 0.15 &&
        other.x0 - run.x1 < run.height * 0.25 &&
        /^[-−–+]?(?:\d{1,3}|\p{L})$/u.test(other.text) &&
        !ownedByBar(other, run)
    );
    // "x" and "(x + 1)" take exponents. "word" takes a footnote.
    if (!exponent || !/(?:^|[^\p{L}])\p{L}$|\d$|\)$/u.test(run.text)) return run;
    used.add(exponent);
    const raised: Run = { ...run, text: `${run.text}^${/^[\d\p{L}]+$/u.test(exponent.text) ? exponent.text : wrap(exponent.text)}`, x1: exponent.x1, from: [...run.from, ...exponent.from] };
    changed.push(raised);
    return raised;
  });
  return { runs: result.filter((run) => !used.has(run)), changed };
}

/** A small mark touching the end of a word belongs to that word. After a number it could be a loose piece of a fraction. */
const isFootnote = (run: Run, word: Run) =>
  /\p{L}{2,}$/u.test(word.text) && run.height < word.height * 0.85 && Math.abs(run.y - word.y) < word.height * 0.8 && Math.abs(run.x0 - word.x1) < word.height * 0.25;

/** The line of a table cell looks like a fraction bar, except that upright lines meet it. */
const inTable = (bar: Rule, rules: Rule[]) =>
  rules.some((rule) => rule.x1 - rule.x0 < 2 && rule.y1 - rule.y0 > 6 && rule.y0 - 2 <= bar.y0 && rule.y1 + 2 >= bar.y0 && (Math.abs(rule.x0 - bar.x0) < 2.5 || Math.abs(rule.x0 - bar.x1) < 2.5));

function buildFraction(bar: Rule, runs: Run[]): { fraction: Run; parts: Run[] } | null {
  const inside = (run: Run) => run.x0 >= bar.x0 - run.height * 0.3 && run.x1 <= bar.x1 + run.height * 0.3;
  const near = runs.filter((run) => overlaps(run, bar));
  // The nearest line of text on each side of the bar.
  const above = near.filter((run) => run.y > bar.y0 && run.y - bar.y0 < run.height * 1.1);
  const below = near.filter((run) => run.y < bar.y0 && bar.y0 - run.y < run.height * 1.7);
  if (!above.length || !below.length || ![...above, ...below].every(inside)) return null;

  const top = join(above);
  const bottom = join(below);
  const widest = Math.max(...[above, below].map((side) => Math.max(...side.map((run) => run.x1)) - Math.min(...side.map((run) => run.x0))));
  const height = Math.max(...above.map((run) => run.height));
  if (bar.x1 - bar.x0 > widest + height * 1.2) return null;
  // An underlined title over another title is not a fraction.
  if (WORD.test(top) || WORD.test(bottom) || !/[\p{L}\d]/u.test(top) || !/[\p{L}\d]/u.test(bottom)) return null;

  const parts = [...above, ...below];
  return {
    parts,
    fraction: {
      text: `${part(top, PLAIN_TOP)}/${part(bottom, PLAIN_BOTTOM)}`,
      x0: Math.min(bar.x0, ...parts.map((run) => run.x0)),
      x1: Math.max(bar.x1, ...parts.map((run) => run.x1)),
      y: bar.y0 - height * BAR_RISE,
      height,
      from: parts.flatMap((run) => run.from),
      kind: "fraction"
    }
  };
}

/** A fraction followed closely by a letter or a parenthesis multiplies it: `(2/3)x`, never `2/3x`. */
function closeFractions(line: Run[]): Run[] {
  const sorted = [...line].sort((a, b) => a.x0 - b.x0);
  return sorted.map((run, index) => {
    const after = sorted[index + 1];
    const multiplies = run.kind === "fraction" && after && (after.kind === "fraction" || /^[\p{L}\d(]/u.test(after.text)) && !/^\p{L}{2,}/u.test(after.text);
    return multiplies ? { ...run, text: wrap(run.text), kind: "text" as const } : run;
  });
}

/** Could this page hold a stacked fraction? One short piece sits above another, with text level between them. */
export function mayStack(items: TextItem[]): boolean {
  const pieces = items.filter((item) => item.str.trim() && item.height > 0);
  const short = pieces.filter((item) => /[\p{L}\d]/u.test(item.str) && !WORD.test(item.str));
  return short.some((top) =>
    short.some((bottom) => {
      const drop = top.y - bottom.y;
      if (drop < top.height * 0.6 || drop > top.height * 2.8 || top.x >= bottom.x + bottom.width || bottom.x >= top.x + top.width) return false;
      return pieces.some((item) => top.y - item.y > top.height * 0.2 && item.y - bottom.y > top.height * 0.2 && item.x < top.x + top.width + top.height * 4 && item.x + item.width > top.x - top.height * 4);
    })
  );
}

/** The page's text with its math rebuilt, or null when there is nothing to rebuild. */
export function rebuildMath(items: TextItem[], rules: Rule[]): string | null {
  const bars = rules
    .filter((rule) => rule.y1 - rule.y0 < 2.5 && rule.x1 - rule.x0 > 3 && !inTable(rule, rules))
    // Inner fractions first, so a fraction can sit inside a longer one.
    .sort((a, b) => a.x1 - a.x0 - (b.x1 - b.x0));
  const raised = raiseExponents(toRuns(items), bars);
  let runs = raised.runs;
  const rebuilt = new Set<Run>(raised.changed);
  for (const bar of bars) {
    const built = buildFraction(bar, runs);
    if (!built) continue;
    for (const run of built.parts) rebuilt.delete(run);
    runs = [...runs.filter((run) => !built.parts.includes(run)), built.fraction];
    rebuilt.add(built.fraction);
  }
  if (!rebuilt.size) return null;

  const lines = new Map<number, string>();
  const replaced = new Set<number>();
  const done = new Set<Run>();
  for (const anchor of rebuilt) {
    if (done.has(anchor)) continue;
    const level = runs.filter((run) => Math.abs(run.y - anchor.y) < Math.min(run.height, anchor.height) * 0.4);
    const line = [...level, ...runs.filter((run) => !level.includes(run) && level.some((word) => isFootnote(run, word)))];
    line.forEach((run) => done.add(run));
    const from = line.flatMap((run) => run.from);
    from.forEach((index) => replaced.add(index));
    lines.set(Math.min(...from), join(closeFractions(line)));
  }

  let text = "";
  let afterLine = false;
  items.forEach((item, index) => {
    const line = lines.get(index);
    if (line !== undefined) text += `${text && !text.endsWith("\n") ? "\n" : ""}${line}\n`;
    // The rebuilt line already ended itself.
    else if (!replaced.has(index) && !(afterLine && !item.str.trim())) text += item.str + (item.hasEOL ? "\n" : "");
    if (line !== undefined) afterLine = true;
    else if (item.str.trim() && !replaced.has(index)) afterLine = false;
  });
  return text;
}
