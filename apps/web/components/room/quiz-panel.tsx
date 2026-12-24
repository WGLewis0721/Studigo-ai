"use client";

import { AnswerChoices } from "./answer-choices";
import { AssessmentModePicker } from "./assessment-mode-picker";
import { ReadAloudControl } from "./read-aloud-control";
import { ASSESSMENT_MODES, QUIZ_QUESTION_COUNTS, spokenExplanation, spokenQuestion, type AssessmentMode } from "@/lib/practice-assessment";
import { ActivityProgress } from "./activity-progress";
import { StudyRoomEmptyState } from "./study-room-empty-state";
import { TopicReadout } from "./topic-readout";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { readMathAsk } from "@/lib/math-question";
import { comebackIntro, comebackResult, comebacksWaiting, type ComebackNote } from "@/lib/practice-comeback";
import { MathAnswer, MathPrompt, WorkedAnswer } from "./math-question";
import { useTopOfPage } from "./use-top-of-page";
import type { Topic } from "@/lib/rooms";
import { createGestureBook, operationHeaders } from "@/lib/ai-operation-client";
import { CitationChips, type Citation } from "./citations";
import { StudigoMascot } from "@/components/studigo-mascot";
import { ChipSelect, HeaderChip, HeaderMascot } from "./mode-header";
import { useCompanion } from "@/components/companion/companion";
import { WornFigure } from "@/components/companion/worn-figure";
import { useHoldWins } from "@/components/rewards/wardrobe-provider";
import "./phase3-rooms.css";

const BLANK_MARKER = "____";

type QuestionKind = "multiple_choice" | "short_answer" | "true_false" | "fill_blank";

type Question = {
  id: string;
  kind: QuestionKind;
  prompt: string;
  choices: string[];
  difficulty: string;
  topic_id: string | null;
  /** Set when the student missed or guessed this one before. */
  comeback?: ComebackNote | null;
};

type Result = {
  isCorrect: boolean;
  score: number;
  feedback: string;
  confidence: number | null;
  correctChoice: number | null;
  expectedAnswer: string | null;
  explanation: string;
  citations: Citation[];
};

type Answered = { score: number; confidence: number | null; isCorrect: boolean; comeback: boolean };

/**
 * Confidence is collected alongside an answer. Phase 3 uses a separate submit
 * action; the legacy presentation keeps confidence-as-submit for rollback.
 */
const CONFIDENCE_LEVELS = [
  { value: 1 as const, label: "Guessing", hint: "No real idea" },
  { value: 2 as const, label: "Fairly sure", hint: "Think so" },
  { value: 3 as const, label: "Confident", hint: "I know this" }
];

const KIND_LABELS: Record<QuestionKind, string> = {
  multiple_choice: "Multiple choice",
  short_answer: "Short answer",
  true_false: "True or false",
  fill_blank: "Fill in the blank"
};

function RematchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12a7 7 0 1 0 2.2-5.1L4.5 9.4" /><path d="M4.5 4.6v4.8h4.8" />
    </svg>
  );
}

/** Renders the stem with the blank shown as an inline slot. */
function BlankPrompt({ prompt, filled }: { prompt: string; filled: string }) {
  const [before, after] = prompt.split(BLANK_MARKER);
  return (
    <>
      {before}
      <span className={`inlineBlank ${filled ? "inlineBlankFilled" : ""}`}>{filled || "?"}</span>
      {after}
    </>
  );
}

export function QuizPanel({
  roomId,
  topics,
  hasMaterials,
  initialTopicIds,
  onGraded,
  phase3Ui
}: {
  roomId: string;
  topics: Topic[];
  hasMaterials: boolean;
  initialTopicIds: string[] | null;
  onGraded: () => void;
  phase3Ui?: boolean;
}) {
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>(() => {
    const asked = topics.filter((topic) => initialTopicIds?.includes(topic.id));
    return (asked.length ? asked : topics).map((topic) => topic.id);
  });
  const topicIds = topics.filter((topic) => selectedTopicIds.includes(topic.id)).map((topic) => topic.id);
  const [count, setCount] = useState<number>(5);
  const [modes, setModes] = useState<AssessmentMode[]>([...ASSESSMENT_MODES]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [confidenceDraft, setConfidenceDraft] = useState<1 | 2 | 3 | null>(null);
  const [written, setWritten] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [answered, setAnswered] = useState<Answered[]>([]);
  const [loading, setLoading] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gestures = useRef(createGestureBook());
  const [, startTransition] = useTransition();
  const companion = useCompanion();
  const [ready, setReady] = useState<Record<string, number>>({});

  const current = questions[index];
  const finished = questions.length > 0 && index >= questions.length;
  useHoldWins(questions.length > 0 && !finished);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useTopOfPage(headingRef, finished ? "finished" : current?.id ?? null);
  const usesChoices = current?.kind === "multiple_choice" || current?.kind === "true_false";
  const math = current ? readMathAsk(current.prompt) : null;
  const waiting = comebacksWaiting(topicIds.reduce((sum, id) => sum + (ready[id] ?? 0), 0));
  const hasAnswer = usesChoices ? selected !== null : written.trim().length > 0;
  const phase3 = phase3Ui ?? process.env.NEXT_PUBLIC_STUDIGO_PHASE3_FOUNDATION_UI === "1";
  const topicSelector = (className: string) => <TopicReadout topics={topics} selectedIds={topicIds} heading="TOPICS AND PRACTICE" className={className} disabled={loading}
    onToggle={(id) => setSelectedTopicIds((ids) => ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id])}
    onSelectAll={() => setSelectedTopicIds(topics.map((topic) => topic.id))} />;

  const loadReady = useCallback(async () => {
    if (roomId === "fixture") return;
    try {
      const response = await fetch(`/api/quiz?roomId=${encodeURIComponent(roomId)}`, { cache: "no-store" });
      const payload = await response.json() as { comebacks?: Record<string, number> };
      if (response.ok) setReady(payload.comebacks ?? {});
    } catch { /* The reminder is a bonus. The quiz works without it. */ }
  }, [roomId]);
  useEffect(() => { if (!questions.length || finished) void loadReady(); }, [loadReady, questions.length, finished]);

  async function build() {
    if (!modes.length || !topicIds.length) return;
    const body = JSON.stringify({ roomId, topicIds, count, kinds: modes });
    const attempt = gestures.current.begin("quiz-build", body);
    if (!attempt.started) return;
    setLoading(true);
    setError(null);
    setAnswered([]);
    try {
      const response = await fetch("/api/quiz", { method: "POST", headers: operationHeaders(attempt.id), body });
      gestures.current.finish("quiz-build", response.status);
      const payload = await response.json();
      if (response.status === 202 || response.status === 409 || !response.ok) {
        throw new Error(payload.error || "Could not build a quiz.");
      }

      setQuestions(payload.questions as Question[]);
      setIndex(0);
      setSelected(null);
      setConfidenceDraft(null);
      setWritten("");
      setResult(null);
    } catch (buildError) {
      gestures.current.abort("quiz-build");
      setError(buildError instanceof Error ? buildError.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function submit(confidence: 1 | 2 | 3) {
    if (!current || grading || !hasAnswer) return;
    const body = JSON.stringify({
      questionId: current.id,
      selectedChoice: usesChoices ? selected : null,
      response: usesChoices ? null : written,
      confidence
    });
    const attempt = gestures.current.begin(`quiz-grade:${current.id}`, body);
    if (!attempt.started) return;

    setGrading(true);
    setError(null);
    try {
      const response = await fetch("/api/quiz/attempt", { method: "POST", headers: operationHeaders(attempt.id), body });
      gestures.current.finish(`quiz-grade:${current.id}`, response.status);
      const payload = await response.json();
      if (response.status === 202 || response.status === 409 || !response.ok) {
        throw new Error(payload.error || "Could not grade that answer.");
      }

      setResult(payload as Result);
      setAnswered((previous) => [
        ...previous,
        { score: payload.score as number, confidence, isCorrect: Boolean(payload.isCorrect), comeback: Boolean(current.comeback) }
      ]);
      companion.event(payload.isCorrect ? current.comeback ? "comeback" : "correct" : confidence === 3 ? "blindspot" : "wrong");
      startTransition(onGraded);
    } catch (gradeError) {
      gestures.current.abort(`quiz-grade:${current.id}`);
      setError(gradeError instanceof Error ? gradeError.message : "Something went wrong.");
    } finally {
      setGrading(false);
    }
  }

  function next() {
    if (index + 1 >= questions.length) companion.event("setDone");
    setIndex((value) => value + 1);
    setSelected(null);
    setConfidenceDraft(null);
    setWritten("");
    setResult(null);
  }

  if (!hasMaterials) {
    return (
      <>
        <HeaderMascot state="sources" />
        <StudyRoomEmptyState
          title="Nothing to quiz on yet."
          description="Add and process a document, then Studigo can build source-grounded questions."
        />
      </>
    );
  }

  if (!questions.length || finished) {
    const average = answered.length
      ? Math.round(answered.reduce((sum, item) => sum + item.score, 0) / answered.length)
      : null;
    const blindSpots = answered.filter((item) => item.confidence === 3 && !item.isCorrect).length;
    const beaten = answered.filter((item) => item.comeback && item.isCorrect).length;
    const luckyGuesses = answered.filter((item) => item.confidence === 1 && item.isCorrect).length;

    return (
      <div className="quizSetup roomStudioSetup">
        <div className="setupMain">
        {finished && average !== null && (
          <div className="quizScoreCard">
            <WornFigure pose="celebrate" label="Studigo celebrating" />
            <span className="tinyLabel">SET COMPLETE</span>
            <strong ref={headingRef} tabIndex={-1}>{average}%</strong>
            <small>
              {answered.filter((item) => item.isCorrect).length} of {answered.length} right · your
              mastery has been updated
            </small>
            {beaten > 0 && (
              <p className="calibrationNote">
                You beat {beaten === 1 ? "a question" : `${beaten} questions`} that got you last time!
              </p>
            )}
            {blindSpots > 0 && (
              <p className="calibrationNote">
                You were confident on {blindSpots} answer{blindSpots === 1 ? "" : "s"} you got
                wrong. Those are blind spots. Weak Areas now ranks them first.
              </p>
            )}
            {blindSpots === 0 && luckyGuesses > 0 && (
              <p className="calibrationNote">
                You guessed right {luckyGuesses} time{luckyGuesses === 1 ? "" : "s"}. Worth another
                pass before you count it as known.
              </p>
            )}
          </div>
        )}

        <HeaderChip>
          <ChipSelect
            label={`${count} questions`}
            ariaLabel="Number of quiz questions"
            value={String(count)}
            onChange={(value) => setCount(Number(value))}
            disabled={loading}
          >
            {QUIZ_QUESTION_COUNTS.map((n) => <option key={n} value={n}>{n} questions</option>)}
          </ChipSelect>
        </HeaderChip>

        <div className="setupHeading">
          <span className="tinyLabel">PRACTICE STUDIO / INDEPENDENT RECALL</span>
          <h3>{topicIds.length === 1 ? topics.find((topic) => topic.id === topicIds[0])?.title : `${topicIds.length} topics selected`}</h3>
        </div>
        <p className="setupLead">{finished ? "Go again with a new set." : `${count} questions from up to ${Math.min(count, topicIds.length)} selected topics. Your answers are checked only after you submit each one.`}</p>
        {waiting && <p className="comebackWaiting"><RematchIcon />{waiting}</p>}
        {topicSelector("topicReadoutMobile")}
        <AssessmentModePicker value={modes} onChange={setModes} disabled={loading} />

        {error && (
          <p className="formError" role="alert">
            {error}
          </p>
        )}

        <button className="buttonPrimary" type="button" onClick={() => void build()} disabled={loading || modes.length === 0 || topicIds.length === 0}>
          {loading ? "Writing questions…" : "Start quiz"} <span aria-hidden="true">→</span>
        </button>
        </div>
        {topicSelector("topicReadoutDesktop")}
      </div>
    );
  }

  return (
    <div className="quizMode roomStudioAttempt">
      <ActivityProgress current={index + 1} total={questions.length} label="Question" />
      <span className="tinyLabel">{KIND_LABELS[current.kind]}</span>

      {current.comeback && !result && <p className="comebackNote"><RematchIcon />{comebackIntro(current.comeback, new Date())}</p>}
      <h2 className="quizPrompt" ref={headingRef} tabIndex={-1}>
        {math ? <MathPrompt ask={math} typed={written.trim()} /> : current.kind === "fill_blank" ? (
          <BlankPrompt prompt={current.prompt} filled={written.trim()} />
        ) : (
          current.prompt
        )}
      </h2>
      <ReadAloudControl key={current.id} text={spokenQuestion(current)} label="Read question and choices aloud" />
      {phase3 && !result && <p className="roomStudioInstruction">{usesChoices ? "Choose one answer. You can change it until you submit." : "Write your answer, then choose how sure you feel before submitting."}</p>}

      {usesChoices && <AnswerChoices choices={current.choices} selected={selected} onSelect={setSelected}
        disabled={Boolean(result) || grading} result={result} binary={current.kind === "true_false"} math={Boolean(math)} />}

      {current.kind === "fill_blank" && (
        <input
          className="blankInput"
          value={written}
          onChange={(event) => setWritten(event.target.value)}
          placeholder={math ? "Type a number, like 5 or 2/3" : "The missing word or phrase…"}
          aria-label={math ? "Your answer" : "Fill in the blank"}
          maxLength={120}
          autoComplete="off"
          autoCapitalize="none"
          disabled={Boolean(result) || grading}
        />
      )}

      {current.kind === "short_answer" && (
        <textarea
          className="shortAnswer"
          aria-label="Your answer"
          value={written}
          onChange={(event) => setWritten(event.target.value)}
          placeholder="Answer in a sentence or two…"
          rows={4}
          disabled={Boolean(result) || grading}
        />
      )}

      {error && (
        <p className="formError" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className={`quizFeedback ${result.isCorrect ? "feedbackRight" : "feedbackWrong"}`} role="status">
          <WornFigure pose={result.isCorrect ? "celebrate" : "read"} size={84} />
          <span className="answerKicker">
            {result.isCorrect ? "CORRECT" : "NOT QUITE"} · {result.score}%
          </span>
          <ReadAloudControl key={`feedback-${current.id}`} text={[result.feedback, spokenExplanation(result.explanation ?? "")].filter(Boolean).join(" ")} label="Read answer feedback aloud" />
          {current.comeback && <p className="comebackWon">{comebackResult(current.comeback, result.isCorrect, new Date())}</p>}
          {result.confidence === 3 && !result.isCorrect && (
            <p className="blindSpotFlag">
              You were confident here. This is a blind spot worth a second look.
            </p>
          )}
          {result.confidence === 1 && result.isCorrect && (
            <p className="blindSpotFlag">
              A correct guess is a good start. Try this idea again to check your recall.
            </p>
          )}
          <p>{result.feedback}</p>
          {result.expectedAnswer && !result.isCorrect && (
            <p className="expectedAnswer">
              <strong>{current.kind === "short_answer" ? "A good answer:" : "Answer:"}</strong> {math ? <MathAnswer text={result.expectedAnswer} /> : result.expectedAnswer}
            </p>
          )}
          {result.explanation && result.explanation !== result.feedback && (
            math ? <WorkedAnswer explanation={result.explanation} /> : <p className="answerText">{result.explanation}</p>
          )}
          <CitationChips citations={result.citations ?? []} />
        </div>
      )}

      <div className="quizActions">
        {result ? (
          <button className="buttonPrimary" type="button" onClick={next}>
            {index + 1 === questions.length ? "See results" : "Next question"}{" "}
            <span aria-hidden="true">→</span>
          </button>
        ) : (
          <div className="confidenceRow">
            <span className="tinyLabel">
              {hasAnswer ? "HOW SURE ARE YOU?" : "ANSWER TO CONTINUE"}
            </span>
            <div className="confidenceButtons" role={phase3 ? "group" : undefined} aria-label={phase3 ? "How sure are you?" : undefined}>
              {CONFIDENCE_LEVELS.map((level) => (
                <button
                  key={level.value}
                  type="button"
                  className={`confidenceButton confidence-${level.value}`}
                  disabled={grading || !hasAnswer}
                  aria-pressed={phase3 ? confidenceDraft === level.value : undefined}
                  onClick={() => phase3 ? setConfidenceDraft(level.value) : void submit(level.value)}
                >
                  <strong>{level.label}</strong>
                  <small>{level.hint}</small>
                </button>
              ))}
            </div>
            {phase3 && <button className="buttonPrimary roomStudioSubmit" type="button" disabled={grading || !hasAnswer || confidenceDraft === null} onClick={() => { if (confidenceDraft !== null) void submit(confidenceDraft); }}>
              {grading ? "Checking your answer…" : "Submit answer"} <span aria-hidden="true">→</span>
            </button>}
            <small className="hintText">
              {grading ? "Checking…" : phase3 ? "Your selection is not graded until you press Submit answer." : "Your answer is checked when you rate it."}
            </small>
          </div>
        )}
      </div>
    </div>
  );
}
