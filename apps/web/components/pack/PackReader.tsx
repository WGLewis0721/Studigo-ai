"use client";

import { useEffect, useRef, useState } from "react";
import {
  answerLetter,
  choiceIsCorrect,
  formatPackDate,
  kindLabel,
  sessionKindLabel,
  type PackQuestion,
  type PackTopic,
  type StudyPack
} from "@/lib/study-pack";
import "./pack.css";

function countText(topic: PackTopic): string {
  const parts = [
    [topic.facts.length, "fact", "facts"],
    [topic.terms.length, "term", "terms"],
    [topic.questions.length, "question", "questions"]
  ] as const;
  return parts
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`)
    .join(", ");
}

export function PackReader({ pack, onBack }: { pack: StudyPack; onBack: () => void }) {
  const [topicId, setTopicId] = useState<string | null>(null);
  const topic = pack.topics.find((item) => item.id === topicId);
  if (topic) return <TopicView topic={topic} onBack={() => setTopicId(null)} />;
  return <TopicList pack={pack} onOpen={setTopicId} onBack={onBack} />;
}

function TopicList({ pack, onOpen, onBack }: { pack: StudyPack; onOpen: (id: string) => void; onBack: () => void }) {
  const test = formatPackDate(pack.testDate, true);
  return (
    <section className="pack-panel" aria-labelledby="pack-reader-title">
      <button type="button" className="pack-button pack-button-quiet" onClick={onBack}>All saved packs</button>
      <h2 id="pack-reader-title" className="pack-title">{pack.classTitle}</h2>
      <p className="pack-meta">{test ? `Test: ${test}` : "No test date saved for this class"}</p>
      <p className="pack-note">Practice here does not count toward progress until you practice it in the app.</p>

      {pack.sessions.length > 0 ? (
        <section aria-labelledby="pack-plan-title">
          <h3 id="pack-plan-title" className="pack-heading">Plan</h3>
          <ol className="pack-plan">
            {pack.sessions.map((session, index) => (
              <li key={`${session.date}-${index}`}>
                <p className="pack-plan-day">{formatPackDate(session.date, true) ?? session.date}, {session.minutes} minutes</p>
                <ul>
                  {session.steps.map((step, stepIndex) => (
                    <li key={`${step.topicId}-${stepIndex}`}>{sessionKindLabel(step.kind)}: {step.title}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section aria-labelledby="pack-topics-title">
        <h3 id="pack-topics-title" className="pack-heading">Topics</h3>
        <ol className="pack-topic-list">
          {pack.topics.map((topic) => (
            <li key={topic.id}>
              {topic.status === "ready" ? (
                <button type="button" className="pack-topic" onClick={() => onOpen(topic.id)}>
                  <span className="pack-topic-title">{topic.title}</span>
                  <span className="pack-topic-count">{countText(topic)}</span>
                </button>
              ) : (
                <div className="pack-topic pack-topic-off">
                  <span className="pack-topic-title">{topic.title}</span>
                  <span className="pack-topic-count">Not ready yet</span>
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
    </section>
  );
}

function TopicView({ topic, onBack }: { topic: PackTopic; onBack: () => void }) {
  const [quizzing, setQuizzing] = useState(false);
  if (quizzing) return <Quiz topic={topic} onDone={() => setQuizzing(false)} />;
  return (
    <section className="pack-panel" aria-labelledby="pack-topic-title">
      <button type="button" className="pack-button pack-button-quiet" onClick={onBack}>All topics</button>
      <h2 id="pack-topic-title" className="pack-title">{topic.title}</h2>
      {topic.objective ? <p className="pack-objective">{topic.objective}</p> : null}

      {topic.facts.length > 0 ? (
        <section aria-labelledby="pack-facts-title">
          <h3 id="pack-facts-title" className="pack-heading">Facts from your files</h3>
          <ul className="pack-facts">
            {topic.facts.map((fact, index) => (
              <li key={index}>
                <span>{fact.text}</span>
                {fact.page !== null ? <span className="pack-page">Page {fact.page}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {topic.terms.length > 0 ? (
        <section aria-labelledby="pack-terms-title">
          <h3 id="pack-terms-title" className="pack-heading">Key terms</h3>
          <dl className="pack-terms">
            {topic.terms.map((term) => (
              <div key={term.term}>
                <dt>{term.term}</dt>
                <dd>
                  {term.definition}
                  {term.page !== null ? <span className="pack-page">Page {term.page}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {topic.questions.length > 0 ? (
        <button type="button" className="pack-button" onClick={() => setQuizzing(true)}>Check yourself</button>
      ) : (
        <p className="pack-note">No practice questions are saved for this topic yet.</p>
      )}
    </section>
  );
}

function answerText(question: PackQuestion): string {
  return question.correctIndex === null ? question.answer : `${answerLetter(question.correctIndex)}. ${question.answer}`;
}

function Quiz({ topic, onDone }: { topic: PackTopic; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [finished, setFinished] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const total = topic.questions.length;
  const question = topic.questions[index];

  useEffect(() => {
    if (index > 0 || finished) headingRef.current?.focus();
  }, [index, finished]);

  if (finished || !question) {
    return (
      <section className="pack-panel" aria-labelledby="pack-quiz-done">
        <h2 id="pack-quiz-done" ref={headingRef} tabIndex={-1} className="pack-title">That is the last question for this topic.</h2>
        <p className="pack-note">Read the facts again whenever you like. Practice here does not count toward progress until you practice it in the app.</p>
        <button type="button" className="pack-button" onClick={onDone}>Back to the topic</button>
      </section>
    );
  }

  const isChoice = question.correctIndex !== null;
  const wasRight = isChoice && picked !== null && choiceIsCorrect(question, picked);
  const feedback = !isChoice
    ? "Check your answer against this one."
    : wasRight
      ? "That is the answer."
      : "Not this time. Here is the answer, and the reason for it.";

  function next() {
    if (index + 1 >= total) {
      setFinished(true);
      return;
    }
    setIndex(index + 1);
    setPicked(null);
    setRevealed(false);
  }

  return (
    <section className="pack-panel" aria-labelledby="pack-quiz-question">
      <button type="button" className="pack-button pack-button-quiet" onClick={onDone}>Back to the topic</button>
      <p className="pack-meta">Question {index + 1} of {total}, {kindLabel(question.kind).toLowerCase()}</p>
      <h2 id="pack-quiz-question" ref={headingRef} tabIndex={-1} className="pack-question">{question.prompt}</h2>

      {isChoice ? (
        <div className="pack-choices" role="group" aria-label="Choices">
          {question.choices.map((choice, choiceIndex) => (
            <button
              key={choiceIndex}
              type="button"
              className="pack-choice"
              aria-pressed={picked === choiceIndex}
              disabled={revealed}
              onClick={() => setPicked(choiceIndex)}
            >
              <span className="pack-choice-letter">{answerLetter(choiceIndex)}</span>
              <span className="pack-choice-text">{choice}</span>
              {picked === choiceIndex ? <span className="pack-tag">Your pick</span> : null}
              {revealed && question.correctIndex === choiceIndex ? <span className="pack-tag pack-tag-answer">Answer</span> : null}
            </button>
          ))}
        </div>
      ) : null}

      {!revealed ? (
        <button
          type="button"
          className="pack-button"
          disabled={isChoice && picked === null}
          onClick={() => setRevealed(true)}
        >
          {isChoice ? "Check my answer" : "Show the answer"}
        </button>
      ) : (
        <div className="pack-answer">
          <p className="pack-feedback" role="status">{feedback}</p>
          <p><strong>Answer:</strong> {answerText(question)}</p>
          {question.explanation ? <p>{question.explanation}</p> : null}
          {question.pages.length > 0 ? <p className="pack-page">From page {question.pages.join(", ")} of your files</p> : null}
          <button type="button" className="pack-button" onClick={next}>
            {index + 1 >= total ? "Finish" : "Next question"}
          </button>
        </div>
      )}
    </section>
  );
}
