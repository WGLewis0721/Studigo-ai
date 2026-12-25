import { useEffect, useRef, useState } from "react";
import { summarize, type QuizRun } from "./quiz-run";
import { wonBy, type Block, type Proof } from "./results";

/** How long the results wait to hear what the round proved. After that they show what the child saw for themselves. */
const PROOF_MS = 2600;

/** Asks for the saved evidence again as the last answer goes in, and compares it with what there was before the round. */
export function useWon(run: Pick<QuizRun, "phase" | "answers" | "index" | "total">, proof: Proof | null, topicIds: string[], refresh: () => void): Block[] | undefined {
  const [won, setWon] = useState<Block[]>(), before = useRef(proof), asked = useRef<number | null>(null), latest = useRef(proof);
  const { phase, answers } = run, last = run.index + 1 >= run.total;
  useEffect(() => { latest.current = proof; });
  useEffect(() => {
    if (phase === "building") { before.current = latest.current; asked.current = null; setWon(undefined); }
    if (phase === "result" && last && before.current) { asked.current = latest.current?.at ?? null; refresh(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each phase, not for each new `refresh`
  }, [phase, last]);
  useEffect(() => {
    if (phase !== "finished" || won) return;
    const { beaten } = summarize(answers), settle = (after: Proof | null) => setWon(wonBy(before.current, after, topicIds, beaten));
    if (!before.current || (proof && proof.at !== asked.current)) { settle(proof); return; }
    const timer = window.setTimeout(() => settle(null), PROOF_MS);
    return () => window.clearTimeout(timer);
  }, [phase, proof, won, answers, topicIds]);
  return won;
}
