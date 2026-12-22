import { readMathAsk } from "@/lib/math-question";
import { MathPrompt } from "./math-question";
import { RichText } from "./rich-text";

/** Shared question presentation for active tests and their completed reviews. */
export function TestQuestionPrompt({ prompt, kind }: { prompt: string; kind: string }) {
  const math = readMathAsk(prompt);
  if (math) return <div className="testQuestionPrompt"><MathPrompt ask={math} /></div>;
  const text = kind === "fill_blank" ? prompt.replace("____", "______") : prompt;
  return <div className="testQuestionPrompt"><RichText text={text} /></div>;
}
