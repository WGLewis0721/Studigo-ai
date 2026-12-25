"use client";

import "./companion.css";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type RefObject } from "react";
import type { CompanionEvent } from "@/lib/companion-logic";
import { readCompanionPrefs, useCompanionPrefs } from "@/lib/companion-prefs";
import Link from "next/link";
import { useAboutMe } from "@/components/memory/about-me";
import { createCompanion, type CompanionHandle, type HintOffer, type Reader } from "./engine";

/** Set on Home when a room is opened, so he lands in his window instead of just appearing. */
export const LEAP_KEY = "studigo.leap";

type CompanionApi = {
  /** Tell him about something that already happened (an answer graded, a card rated). */
  event(name: CompanionEvent): void;
  thinking(on: boolean): void;
  /** True while the learner is speaking an answer. */
  listening(on: boolean): void;
  /** A voice is about to read `text` aloud: his mouth follows it. Null when he is not there to do it. */
  read(text: string, rate: number): Reader | null;
  /** The hint the page has right now, offered from his card. */
  hint(offer: HintOffer | null): void;
  /** One line of his own. Said only when speech is on. */
  tell(line: string): void;
};

const SILENT: CompanionApi = { event() {}, thinking() {}, listening() {}, read: () => null, hint() {}, tell() {} };
export const CompanionContext = createContext<CompanionApi>(SILENT);

/** For the room's panels. Outside a room (or if his window failed to start) the calls do nothing. */
export function useCompanion() {
  return useContext(CompanionContext);
}

/** Offers the page's own hint from his card. `label` is null while there is none. */
export function useCompanionHint(label: string | null, run: () => void) {
  const { hint } = useCompanion();
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => {
    // Saying nothing when there is none keeps a parent panel from clearing its child's hint.
    if (label === null) return;
    hint({ label, run: () => latest.current() });
    return () => hint(null);
  }, [label, hint]);
}

/**
 * His place above a question on a narrow screen, where a floating window would
 * cover the answers. Its height is part of the page from the start, so nothing
 * moves when he arrives. Empty and hidden wherever he has his card instead.
 * With `here` he comes to this one while it is on the page: the answer was just
 * marked, and that is where the student is looking.
 */
export function CompanionSpot({ here = false }: { here?: boolean }) {
  return <div className="cmpSpot" data-companion-spot={here ? "here" : ""} />;
}

/**
 * Studigo's window for one Study Room. Render the returned `hostRef` on an empty
 * element inside the workspace and provide `api` through CompanionContext.
 * If the engine cannot start, the room carries on without him.
 */
export function useCompanionWindow({ roomId, workspaceRef, tone, live = false }: {
  roomId: string;
  workspaceRef: RefObject<HTMLElement | null>;
  tone: string;
  /** Draw him in 3D (STUDIGO_COMPANION_3D). */
  live?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const handle = useRef<CompanionHandle | null>(null);
  const latest = useRef({ tone, talk: false });
  // Read once per visit to the room, not once per effect run (React runs effects twice in development).
  const arriving = useRef<boolean | null>(null);
  /** What a panel said before he was there to hear it: panels mount first. */
  const offered = useRef<HintOffer | null>(null);
  const talk = useAboutMe()?.talk ?? false;
  const [prefs, updatePrefs] = useCompanionPrefs(roomId, talk);

  useEffect(() => { latest.current = { tone, talk }; });

  /** He is an extra. If anything in his window throws, he is switched off and the room carries on. */
  const safely = useCallback((use: (companion: CompanionHandle) => void) => {
    const companion = handle.current;
    if (!companion) return;
    try {
      use(companion);
    } catch (error) {
      console.error("Studigo's window stopped.", error);
      handle.current = null;
      try { companion.destroy(); } catch { /* already broken */ }
    }
  }, []);

  useEffect(() => {
    // A switch for launch day: set NEXT_PUBLIC_STUDIGO_COMPANION=off to ship the room without him.
    if (process.env.NEXT_PUBLIC_STUDIGO_COMPANION === "off") return;
    const workspace = workspaceRef.current, host = hostRef.current;
    if (!workspace || !host) return;
    if (arriving.current === null) {
      arriving.current = false;
      try {
        arriving.current = window.sessionStorage.getItem(LEAP_KEY) === "1";
        window.sessionStorage.removeItem(LEAP_KEY);
      } catch { /* storage is optional */ }
    }
    try {
      const created = createCompanion(workspace, host, { prefs: readCompanionPrefs(roomId, latest.current.talk), onPrefs: updatePrefs, arriving: arriving.current, live, room: roomId });
      created.setTone(latest.current.tone);
      created.hint(offered.current);
      handle.current = created;
      // Local fixtures have no grading API, so this is how his reactions are exercised by hand.
      if (process.env.NODE_ENV === "development") (window as unknown as { studigoCompanion?: CompanionHandle }).studigoCompanion = created;
    } catch (error) {
      console.error("Studigo's window could not start.", error);
      host.innerHTML = "";
    }
    return () => {
      const companion = handle.current;
      handle.current = null;
      try { companion?.destroy(); } catch { /* nothing left to clean up */ }
    };
  }, [roomId, workspaceRef, updatePrefs, live]);

  useEffect(() => { safely((companion) => companion.setTone(tone)); }, [tone, safely]);
  useEffect(() => { safely((companion) => companion.setPrefs(prefs)); }, [prefs, safely]);

  const api = useMemo<CompanionApi>(() => ({
    event: (name) => safely((companion) => companion.event(name)),
    thinking: (on) => safely((companion) => companion.thinking(on)),
    listening: (on) => safely((companion) => companion.listening(on)),
    read(text, rate) {
      let reader: Reader | null = null;
      safely((companion) => { reader = companion.read(text, rate); });
      return reader;
    },
    hint(offer) { offered.current = offer; safely((companion) => companion.hint(offer)); },
    tell: (line) => safely((companion) => companion.tell(line))
  }), [safely]);

  return { hostRef, api };
}

/** Room Settings: how Studigo behaves in this room. Applies at once, like the room color. */
export function RoomCompanionSettings({ roomId, live = false }: { roomId: string; live?: boolean }) {
  const about = useAboutMe();
  const [prefs, update] = useCompanionPrefs(roomId, about?.talk);
  return (
    <div className="companionSettings">
      <span className="tinyLabel">STUDIGO IN THIS ROOM</span>
      <label className="cmpToggle">
        <b>Speech <small>(whole room)</small></b>
        <small>Studigo says a short line now and then. Off until you turn it on.</small>
        <input type="checkbox" checked={prefs.speech} onChange={(event) => update({ speech: event.target.checked })} />
      </label>
      {live && <label className="cmpToggle">
        <b>Voice <small>(whole room)</small></b>
        <small>You can hear him, with his words on screen. Off until you turn it on.</small>
        <input type="checkbox" checked={prefs.sound} onChange={(event) => update({ sound: event.target.checked })} />
      </label>}
      {live && <label className="cmpToggle">
        <b>Calm</b>
        <small>He stays with you and moves less.</small>
        <input type="checkbox" checked={prefs.calm} onChange={(event) => update({ calm: event.target.checked })} />
      </label>}
      <label className="cmpToggle">
        <b>His window</b>
        <small>{live ? "He sits beside every page of this room. Off keeps him in his seat." : "He sits in a corner of every page of this room. Off keeps him in his seat."}</small>
        <input type="checkbox" checked={!prefs.seated} onChange={(event) => update({ seated: !event.target.checked })} />
      </label>
      {about && <Link className="companionMemory" href="/app/memory">What Studigo remembers about you</Link>}
    </div>
  );
}
