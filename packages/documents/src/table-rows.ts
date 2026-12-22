import { isMathLine } from "./math-lines";

const STARTS_PROBLEM = /^\d{1,3}[.)]\s/;

/**
 * One table row as text. A table of facts keeps its row on one line. A
 * worksheet that only uses the table for layout gets a line for each problem.
 */
export function writeRow(cells: string[][]): string {
  const joined: string[][] = [];
  for (const lines of cells) {
    const before = joined.at(-1);
    // "1." in a cell of its own belongs to the problem beside it.
    if (before?.length === 1 && /^\d{1,3}[.)]$/.test(before[0]!) && lines.length) joined[joined.length - 1] = [`${before[0]} ${lines[0]}`, ...lines.slice(1)];
    else joined.push(lines);
  }
  const problems = joined.flat().filter((line) => STARTS_PROBLEM.test(line));
  if (problems.length > 1 || problems.some(isMathLine)) return joined.flat().join("\n");
  return joined.map((lines) => lines.join(" ")).join(" | ").replace(/[ |]+$/, "");
}
