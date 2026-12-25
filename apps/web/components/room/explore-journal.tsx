"use client";

import { CompanionSpot } from "@/components/companion/companion";
import { useEffect, useMemo, useState } from "react";
import type { ExploreCursor, ExploreGuide, ExploreTopic } from "@/lib/explore-journal";
import { buildExploreChapters, canSwitchExploreQuest, exploreStatus } from "@/lib/explore-journal";
import { TopicTrail } from "./topic-trail";
import "./explore-journal.css";

type Props = {
  roomId: string;
  /** Synthetic visual fixture only. Never a real learner or persisted source. */
  fixture?: boolean;
  topics: ExploreTopic[];
  cursor: ExploreCursor | null;
  sourceCurrent?: boolean;
  /** False when the saved lesson is a dead end, so any topic may be opened. */
  canContinue?: boolean;
  /** The whole guide as one journey. Null keeps the journal to the current quest only. */
  trip?: { next: { id: string; title: string } | null; covered: string[]; total: number } | null;
  onPractice?: () => void;
  busy: boolean;
  error: string | null;
  onStart: (topicId: string) => Promise<boolean>;
  onContinue: () => Promise<boolean>;
  onOpenLesson: () => void;
  onOpenMaterials: () => void;
};

/**
 * A journal, not a grading surface. It can display the current durable cursor
 * but never reconstructs historical quest completion from topic mastery.
 */
export function ExploreJournal({
  roomId, fixture = false, topics, cursor, sourceCurrent, canContinue = true, trip = null, onPractice, busy, error,
  onStart, onContinue, onOpenLesson, onOpenMaterials
}: Props) {
  const [guide, setGuide] = useState<ExploreGuide | null>(null);
  const suggested = trip?.next && (!cursor || cursor.phase === "done") ? trip.next.id : cursor?.topic_id ?? null;
  const [selected, setSelected] = useState<string | null>(suggested ?? topics[0]?.id ?? null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  useEffect(() => {
    if (suggested) setSelected(suggested);
  }, [suggested]);

  useEffect(() => {
    if (fixture) return;
    const controller = new AbortController();
    // This authorized API only returns the learner's actual persisted guide.
    // A stale edition is not authority for chapter-to-quest membership.
    void fetch(`/api/guides/edition?roomId=${encodeURIComponent(roomId)}`, {
      cache: "no-store", signal: controller.signal
    }).then(async (response) => {
      if (!response.ok) return null;
      return await response.json() as { edition?: ExploreGuide | null; updateAvailable?: boolean };
    }).then((payload) => {
      if (!controller.signal.aborted) setGuide(payload && !payload.updateAvailable ? payload.edition ?? null : null);
    }).catch(() => {
      if (!controller.signal.aborted) setGuide(null);
    });
    return () => controller.abort();
  }, [roomId, fixture]);

  const chapters = useMemo(() => buildExploreChapters(topics, guide), [topics, guide]);
  const activeTopic = topics.find((topic) => topic.id === selected) ?? topics[0] ?? null;
  const status = activeTopic ? exploreStatus(activeTopic.id, cursor, sourceCurrent, trip?.covered) : "available";
  const blocked = Boolean(activeTopic && !canSwitchExploreQuest(activeTopic.id, cursor, canContinue));
  const isCurrent = Boolean(activeTopic && cursor?.topic_id === activeTopic.id);
  const disabled = busy || working;
  const recommendedNext = trip ? trip.next : cursor?.phase === "done" ? [...topics]
    .sort((a, b) => a.order_index - b.order_index || a.id.localeCompare(b.id))
    .find((topic) => topic.order_index > (topics.find((item) => item.id === cursor.topic_id)?.order_index ?? Infinity)) ?? null : null;

  const evidence = status === "source_changed" ? "Your pages changed since you started. Start again to use the new ones."
    : trip ? null
      : isCurrent && sourceCurrent === true ? "Current lesson source verified"
        : "Source evidence is checked when you begin";
  const currentTitle = topics.find((topic) => topic.id === cursor?.topic_id)?.title;
  const openLabel = disabled ? "Opening…" : status === "source_changed" ? "Start again →"
    : isCurrent ? (cursor?.paused ? "Resume quest →" : status === "reading_complete" ? "View completion →" : "Continue quest →")
      : status === "reading_complete" ? "Do it again →" : "Start quest →";
  const details = <>
    {blocked && <p className="exploreJournalNotice" role="status">
      {trip ? `Finish ${currentTitle ?? "the quest you started"} first, so you don't lose your place.`
        : "Your current quest is unfinished. Continue it first; switching now would replace its saved position."}
    </p>}
    {status === "reading_complete" && <p className="exploreJournalNotice">
      {trip ? "You finished this one." : "Guided reading complete. This is not evidence of independent mastery."}
    </p>}
    {status === "reading_complete" && recommendedNext && isCurrent && (
      <button type="button" className="ghostButton" onClick={() => setSelected(recommendedNext.id)}>
        Next suggested quest: {recommendedNext.title} →
      </button>
    )}
  </>;

  const enter = async () => {
    if (!activeTopic || disabled || blocked) return;
    if (isCurrent && status !== "source_changed") {
      if (cursor?.paused) {
        setWorking(true);
        try { if (await onContinue()) onOpenLesson(); }
        finally { setWorking(false); }
      } else onOpenLesson();
      return;
    }
    setWorking(true);
    try { if (await onStart(activeTopic.id)) onOpenLesson(); }
    finally { setWorking(false); }
  };

  return <section className="exploreJournal" aria-label="Explore quest journal">
    <CompanionSpot />
    {fixture && <p className="learnMissionFixture">Synthetic Explore visual fixture · no saved progress or real source evidence.</p>}
    <header className="exploreJournalHead">
      <div>
        <p className="tinyLabel">LEARN · EXPLORE</p>
        <h2>Quest journal</h2>
        {trip && topics.length > 0 ? <>
          <TopicTrail done={trip.covered.length} total={trip.total} />
          <p>{trip.covered.length === 0 ? "Your guide, one topic at a time. Nothing here is graded."
            : trip.next ? `${trip.covered.length} of ${trip.total} topics done. Keep going!` : "You finished every topic in your guide!"}</p>
          {!trip.next && onPractice && <button className="buttonPrimary" type="button" onClick={onPractice}>Practice {trip.total === 1 ? "it" : `all ${trip.total} topics`} →</button>}
        </> : <p>Choose a topic from your materials. Each quest is a guided reading, not a graded test.</p>}
      </div>
    </header>
    {error && <p className="formError" role="alert">{error}</p>}
    {topics.length === 0 ? <div className="learnInvitation">
      <h3>No guide topics yet</h3>
      <p>Prepare your study material before starting a learning quest.</p>
      <button className="buttonPrimary" type="button" onClick={onOpenMaterials}>Open Materials</button>
    </div> : <>
      <div className="exploreJournalQuickStart">
        <span className="tinyLabel">SELECTED QUEST</span>
        <h3>{activeTopic?.title ?? "Choose a topic"}</h3>
        <div className="exploreJournalActions">
          <button className="buttonPrimary" type="button" disabled={disabled || blocked || !activeTopic} onClick={() => void enter()}>
            {openLabel}
          </button>
          <button className="ghostButton" type="button" onClick={onOpenMaterials}>View materials</button>
        </div>
        <p>{activeTopic?.objective || "Learn about this topic using your uploaded study material."}</p>
        {evidence && <div className="exploreJournalEvidence">{evidence}</div>}
        {details}

      </div>
      <div className="exploreJournalLayout">
      <div className="exploreJournalChapters" aria-label="Chapters and quests">
        {chapters.map((chapter, index) => {
          const closed = collapsed.includes(chapter.id);
          return <section className="exploreJournalChapter" key={chapter.id}>
            <button type="button" className="exploreJournalChapterKey"
              aria-expanded={!closed}
              aria-controls={`explore-chapter-${index}`}
              onClick={() => setCollapsed((old) => closed ? old.filter((id) => id !== chapter.id) : [...old, chapter.id])}>
              <span>{chapter.title}</span><span aria-hidden="true">{closed ? "+" : "−"}</span>
            </button>
            <div id={`explore-chapter-${index}`} hidden={closed}>
              {chapter.quests.map((topic) => {
                const state = exploreStatus(topic.id, cursor, sourceCurrent, trip?.covered);
                return <button key={topic.id} type="button"
                  className="exploreJournalQuest"
                  aria-pressed={activeTopic?.id === topic.id}
                  onClick={() => setSelected(topic.id)}>
                  <span className="exploreJournalQuestName">{topic.title}</span>
                  <small>{state === "reading_complete" ? (trip ? "Done ✓" : "Reading complete") : state === "in_progress"
                    ? (cursor?.paused ? "Paused" : "In progress") : state === "source_changed" ? "Source changed" : "Available"}</small>
                </button>;
              })}
            </div>
          </section>;
        })}
      </div>
      <div className="exploreJournalDetail">
        <span className="tinyLabel">QUEST DETAILS</span>
        <h3>{activeTopic?.title ?? "Choose a topic"}</h3>
        <p>{activeTopic?.objective || "Learn about this topic using your uploaded study material."}</p>
        {evidence && <div className="exploreJournalEvidence">{evidence}</div>}
        {details}
        <div className="exploreJournalActions">
          <button className="buttonPrimary" type="button" disabled={disabled || blocked || !activeTopic} onClick={() => void enter()}>
            {openLabel}
          </button>
          <button className="ghostButton" type="button" onClick={onOpenMaterials}>View materials</button>
        </div>
      </div>
    </div></>}
  </section>;
}
