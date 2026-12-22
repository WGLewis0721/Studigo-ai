const PAIR = /[\dA-Za-z)²³]\s*[+\-−–×÷*/=]\s*[\dA-Za-z(√−-]|\d\s*=\s*[?_]*$/;
const ONLY_MATH = /^[\dA-Za-z\s+\-−–×÷*/=()[\].,:?_^√²³·<>≤≥]+$/;

/** Is this line a printed problem such as "3. 2(x − 3) + 4 = 10"? A line with real words is not. */
export function isMathLine(line: string): boolean {
  const text = line.trim();
  return /\d/.test(text) && ONLY_MATH.test(text) && PAIR.test(text) && !/[A-Za-z]{3,}/.test(text);
}
