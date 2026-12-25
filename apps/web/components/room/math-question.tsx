import { readMathSteps, type MathAsk, type MathStep } from "@/lib/math-question";
import { MathText } from "./math-text";
import "./math-question.css";

const LOOKS_LIKE_MATH = /^[a-z]?[\d\s.,/=+-]*$/i;

/** Draws what the student typed, so 5/6 turns into a real fraction. Words stay words. */
export function MathAnswer({ text }: { text: string }) {
  return /\d/.test(text) && LOOKS_LIKE_MATH.test(text) ? <MathText source={text} /> : <>{text}</>;
}

function Blank({ typed }: { typed: string }) {
  return <span className={`inlineBlank ${typed ? "inlineBlankFilled" : ""}`}>{typed ? <MathAnswer text={typed} /> : "?"}</span>;
}

/** A math question: what to do, then the problem on a line of its own. */
export function MathPrompt({ ask, typed = "" }: { ask: MathAsk; typed?: string }) {
  const under = ask.blank !== null && ask.blank !== "=";
  return (
    <span className="mathAsk">
      <span className="mathAskLead">{ask.lead}</span>
      <span className="mathAskProblem">
        <MathText source={ask.claim !== null && !ask.claim.includes("=") ? `${ask.math} = ${ask.claim}` : ask.math} />
        {ask.blank === "=" && <span className="mathAskBlank">= <Blank typed={typed} /></span>}
      </span>
      {under && <span className="mathAskBlank"><MathText source={ask.blank!} /> <Blank typed={typed.replace(/^[a-z]\s*=\s*/i, "")} /></span>}
      {ask.claim?.includes("=") && <span className="mathAskClaim"><MathText source={ask.claim} /> solves it.</span>}
    </span>
  );
}

export const WorkedSteps = ({ steps }: { steps: MathStep[] }) => (
  <ol className="workedSteps" aria-label="How it works">
    {steps.map((step, index) => <li key={index}><span>{step.word}</span><MathText source={step.math} /></li>)}
  </ol>
);

/** The worked answer, one checked step to a line. Anything else is shown as it was written. */
export function WorkedAnswer({ explanation }: { explanation: string }) {
  const worked = readMathSteps(explanation);
  if (!worked) return <p className="answerText">{explanation}</p>;
  return (
    <>
      <WorkedSteps steps={worked.steps} />
      {worked.note && <p className="workedNote">{worked.note}</p>}
    </>
  );
}
