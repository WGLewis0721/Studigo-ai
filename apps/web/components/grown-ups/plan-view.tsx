"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { PlanRoom } from "@/lib/grown-ups-store";
import { SavePack } from "@/components/pack/SavePack";
import { CHOICES_KEY, DAY_NAMES, DEFAULT_CHOICES, KIND_WORDS, MINUTE_CHOICES, parseChoices, planFor, testDay, toggleDay, type PlanChoices } from "./plan-choices";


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
          {DAY_NAMES.map((name, day) => (
            <button
              key={name}
              type="button"
              className="guToggle"
              aria-pressed={choices.days.includes(day)}
              aria-label={name}
              onClick={() => change({ ...choices, days: toggleDay(choices.days, day) })}
            >
              {name.slice(0, 3)}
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
