export { format, formatEquation, type Equation, type Node } from "./ast";
export { evaluateSteps, type ArithmeticResult, type ArithmeticStep } from "./arithmetic";
export type { Diagnosis, ErrorKind } from "./diagnose";
export { relatedProblem } from "./generate";
export type { SolutionSet } from "./linear";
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
} from "./parse";
export { add, eq, formatDecimal, formatFraction, formatMixed, isInteger, lcm, parseDecimal, rat, type Rational } from "./rational";
export { likelySlips, type LikelySlip } from "./slips";
export { simplify, solve, type Answer, type RuleId, type SimplifyResult, type SolveResult, type SolveStep } from "./solve";
export {
  checkWork,
  problemAnswer,
  readProblem,
  substitutionCheck,
  type LineVerdict,
  type Problem,
  type ProblemResult,
  type UnsupportedReason,
  type WorkVerdict
} from "./verify";
