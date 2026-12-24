"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { LearnerProfile } from "@studigo/learning";
import type { RoomReadiness, Topic } from "@/lib/rooms";
import type { Calibration, WeakArea } from "@/lib/study-planning";
import { progressHeadline, stampsFor, surenessLine, topicLine, type StampId } from "@/lib/progress-view";
import { StudigoFigure } from "@/components/companion/figure";
import { HeaderMascot } from "./mode-header";
import "./phase3-rooms.css";
import "./progress-panel.css";

const ICONS: Record<StampId, ReactNode> = {
  own: <path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6-4.4-4.2 6-.8z" />,
  still: <path d="M19.6 14.6A8.2 8.2 0 0 1 9.4 4.4a8.2 8.2 0 1 0 10.2 10.2z" />,
  somewhere: <path d="M4.5 19.5L19.5 4.5M10 4.5h9.5V14" />
};

function Stamp({ id, word, earned }: { id: StampId; word: string; earned: boolean }) {
  return (
    <li className="stamp" data-stamp={id} data-earned={earned || undefined}>
      <span className="stampMark" aria-hidden="true"><svg viewBox="0 0 24 24">{ICONS[id]}</svg></span>
      <span className="stampWord">{word}<span className="srOnly">{earned ? ": earned" : ": not yet"}</span></span>
    </li>
  );
}

/** Progress as a card of stamps. Each one is a different thing the student really did, never a score. */
export function ProgressPanel({ topics, areas, readiness, calibration, onStudy, onOpenMaterials }: {
  topics: Topic[];
  areas: WeakArea[];
  readiness: RoomReadiness;
  calibration: Calibration;
  onStudy: (mode: WeakArea["recommendation"], topicId: string) => void;
  onOpenMaterials: () => void;
}) {
  // The server does not know what day it is where the student lives.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const headline = progressHeadline(topics, areas, now);
  const sureness = surenessLine(calibration);
  const cards = topics.flatMap((topic) => topic.canonical?.profile
    ? [{ topic, canonical: topic.canonical as NonNullable<Topic["canonical"]> & { profile: LearnerProfile }, next: areas.find((area) => area.topic.id === topic.id) }]
    : []);

  return (
    <div className="progressPage roomEvidence">
      <HeaderMascot state={headline.action ? "explain" : "celebrate"} />
      <section className="progressTop" aria-labelledby="progress-title">
        <h2 id="progress-title">{headline.title}</h2>
        <StudigoFigure pose={headline.action ? "wave" : "celebrate"} size={96} />
        <p>{headline.line}</p>
        {headline.action && (
          <button type="button" className="buttonPrimary" onClick={() => onStudy(headline.action!.mode, headline.action!.topicId)}>
            {headline.action.label} <span aria-hidden="true">→</span>
          </button>
        )}
      </section>

      <section aria-labelledby="stamp-title" className="stampBook">
        <h3 id="stamp-title">Your stamps</h3>
        <ul className="stampCards">
          {cards.map(({ topic, canonical, next }) => (
            <li key={topic.id} className="stampCard">
              <h4>{topic.title}</h4>
              <ul className="stampRow">{stampsFor(canonical.profile).map((stamp) => <Stamp key={stamp.id} {...stamp} />)}</ul>
              <p>{topicLine(canonical, now)}</p>
              {!canonical.supported
                ? <button type="button" className="stampGo" onClick={onOpenMaterials}>Open materials</button>
                : <button type="button" className="stampGo" onClick={() => onStudy(next?.recommendation ?? "quiz", topic.id)} aria-label={`${next?.recommendation === "learn" ? "Learn" : "Practice"} ${topic.title}`}>{next?.recommendation === "learn" ? "Learn it" : "Practice"}</button>}
            </li>
          ))}
        </ul>
        <details className="stampGuide">
          <summary>How stamps work</summary>
          <dl>
            <div><dt>On your own</dt><dd>You got it right with no hints. Picking from a list takes two, because one can be luck.</dd></div>
            <div><dt>Still got it</dt><dd>You came back after a night away and still knew it. If it slips later, I take this one back until you win it again.</dd></div>
            <div><dt>Somewhere new</dt><dd>You used it on a kind of question you hadn&apos;t seen. Coach asks those once you&apos;re strong on a topic.</dd></div>
          </dl>
          <p>Hints are fine. They help you get there. They just don&apos;t earn a stamp, and neither does reading a lesson or looking at an answer.</p>
        </details>
      </section>

      {sureness && (
        <section className="surenessCard" aria-labelledby="sureness-title">
          <h3 id="sureness-title">{sureness.title}</h3>
          <p>{sureness.line}</p>
        </section>
      )}

      <details className="stampGuide progressNumbers">
        <summary>The numbers, for you or a grown-up</summary>
        <dl>
          <div><dt>Questions right</dt><dd>{readiness.correctAnswers} of {readiness.questionsAnswered}, from quizzes and practice tests</dd></div>
          <div><dt>Topics practiced</dt><dd>{readiness.practicedTopicCount} of {readiness.topicCount}</dd></div>
          <div><dt>Flashcards ready</dt><dd>{readiness.cardsDue}</dd></div>
          {calibration.accuracy !== null && <div><dt>Sure and right</dt><dd>{calibration.accuracy}% match between how sure you felt and how it went, over {calibration.reported} answers</dd></div>}
        </dl>
        <p>None of this is a grade, and it doesn&apos;t guess what you&apos;ll get on a test.</p>
      </details>
    </div>
  );
}
