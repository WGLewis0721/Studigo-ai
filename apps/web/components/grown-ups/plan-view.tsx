"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { familyPlan, type FamilyPlan, type FamilyStepKind } from "@/lib/family-plan";
import type { Topic } from "@/lib/rooms";
import { SavePack } from "@/components/pack/SavePack";
import { CHOICES_KEY, DEFAULT_CHOICES, MINUTE_CHOICES, parseChoices, toggleDay, type PlanChoices } from "./plan-choices";

export type PlanRoom = { id: string; title: string; testDate: string | null; topics: Topic[] | null };

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const KIND_WORDS: Record<FamilyStepKind, string> = { remember: "Remember", learn: "Lesson", alone: "Try alone" };

/** Choices are remembered on this device only. Storage can be blocked, so the defaults still work. */
function readChoices(): PlanChoices {
  try {
    return parseChoices(window.localStorage.getItem(CHOICES_KEY));
  } catch {
    return DEFAULT_CHOICES;
  }
}

function writeChoices(choices: PlanChoices) {
  try {
    window.localStorage.setItem(CHOICES_KEY, JSON.stringify(choices));
  } catch {
    // Not remembered on this device; the next visit starts from the defaults.
  }
}

function planFor(room: PlanRoom | undefined, choices: PlanChoices, now: number, zone: number): FamilyPlan | null {
  if (!room?.topics) return null;
  try {
    return familyPlan({ topics: room.topics, testDate: room.testDate, days: choices.days, minutes: choices.minutes, now, zone });
  } catch {
    return null;
  }
}

function testDay(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
}

export function PlanView({ rooms, now }: { rooms: PlanRoom[]; now: number }) {
  const [roomId, setRoomId] = useState(rooms[0]?.id ?? "");
  const [choices, setChoices] = useState<PlanChoices>(DEFAULT_CHOICES);
  const [zone, setZone] = useState(0);
  useEffect(() => {
    setChoices(readChoices());
    setZone(-new Date().getTimezoneOffset());
  }, []);

  const room = rooms.find((candidate) => candidate.id === roomId) ?? rooms[0];
  const plan = useMemo(() => planFor(room, choices, now, zone), [room, choices, now, zone]);

  function change(next: PlanChoices) {
    setChoices(next);
    writeChoices(next);
  }

  if (!room) return null;
  const lastIndex = plan ? plan.sessions.length - 1 : -1;

  return (
    <section className="guPlan" aria-labelledby="grown-ups-plan">
      <h2 className="guSectionTitle" id="grown-ups-plan">The plan until the test</h2>

      {rooms.length > 1 && (
        <div className="guRoomPicker" role="group" aria-label="Class">
          {rooms.map((candidate) => (
            <button key={candidate.id} type="button" className="guToggle" aria-pressed={candidate.id === room.id} onClick={() => setRoomId(candidate.id)}>
              {candidate.title}
            </button>
          ))}
        </div>
      )}

      <fieldset className="guFieldset">
        <legend>Study on</legend>
        <div className="guDays">
          {DAY_SHORT.map((short, day) => (
            <button
              key={short}
              type="button"
              className="guToggle"
              aria-pressed={choices.days.includes(day)}
              aria-label={DAY_NAMES[day]}
              onClick={() => change({ ...choices, days: toggleDay(choices.days, day) })}
            >
              {short}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="guFieldset">
        <legend>Minutes a session</legend>
        <div className="guMinutes">
          {MINUTE_CHOICES.map((minutes) => (
            <button key={minutes} type="button" className="guToggle" aria-pressed={choices.minutes === minutes} onClick={() => change({ ...choices, minutes })}>
              {minutes} min
            </button>
          ))}
        </div>
      </fieldset>

      <p className="guBody">
        {room.testDate ? `Test on ${testDay(room.testDate)}.` : "No test date is set, so this covers the next two weeks."}{" "}
        <Link className="guLink" href={`/app/rooms/${room.id}?mode=plan&settings=1`}>Change the test date in this class</Link>
      </p>

      {!plan ? (
        <p className="guNote" role="status">Its history could not be read, so there is no plan yet.</p>
      ) : (
        <>
          {plan.sessions.length === 0 && plan.misses.length === 0 && (
            <p className="guNote">Nothing to plan yet. Topics appear once a class file has been read.</p>
          )}

          <ol className="guSessions">
            {plan.sessions.map((session, index) => {
              const lookBack = room.testDate !== null && index === lastIndex && session.steps.every((step) => step.kind === "remember");
              return (
                <li key={session.date} className="guSession">
                  <h3 className="guSessionTitle">{session.label}</h3>
                  <p className="guSessionMeta">{session.minutes} min</p>
                  {lookBack && <p className="guNote">A light look back before the test. No new work.</p>}
                  <ul className="guSteps">
                    {session.steps.map((step, stepIndex) => (
                      <li key={`${step.topicId}-${step.kind}-${stepIndex}`}>
                        <span className="guKind">{KIND_WORDS[step.kind]}</span> {step.title}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>

          {plan.misses.length > 0 && (
            <div className="guMisses">
              <h3 className="guGroupTitle">Does not fit on these days</h3>
              <p className="guGroupNote">Pick another day, or a longer session, to fit them in.</p>
              <ul className="guList">
                {plan.misses.map((miss) => (
                  <li key={miss.topicId}>{miss.title}</li>
                ))}
              </ul>
            </div>
          )}

          <a
            className="guButton guButtonWide"
            href={`/api/study-pack?roomId=${encodeURIComponent(room.id)}&days=${choices.days.join(",")}&minutes=${choices.minutes}&zone=${zone}`}
          >
            Print the study pack
          </a>
          <SavePack key={`${room.id}:${choices.days.join()}:${choices.minutes}`} roomId={room.id} days={choices.days} minutes={choices.minutes} zone={zone} />
        </>
      )}
    </section>
  );
}
