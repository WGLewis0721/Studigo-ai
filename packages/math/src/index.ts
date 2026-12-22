export { format, formatEquation, type Equation, type Node } from "./ast.js";
export { evaluateSteps, type ArithmeticResult, type ArithmeticStep } from "./arithmetic.js";
export type { Diagnosis, ErrorKind } from "./diagnose.js";
export { relatedProblem } from "./generate.js";
export type { SolutionSet } from "./linear.js";
export {
  MAX_DEPTH,
  MAX_DIGITS,
  MAX_INPUT_LENGTH,
  parse,
  type AmbiguityReason,
  type InvalidReason,
  type Parsed,
  type ParseResult,
  type Reading,
  type UnsupportedClass
} from "./parse.js";
export { formatDecimal, formatFraction, formatMixed, type Rational } from "./rational.js";
export { simplify, solve, type Answer, type RuleId, type SimplifyResult, type SolveResult, type SolveStep } from "./solve.js";
export {
  checkWork,
  problemAnswer,
  readProblem,
  type LineVerdict,
  type Problem,
  type ProblemResult,
  type UnsupportedReason,
  type WorkVerdict
} from "./verify.js";
