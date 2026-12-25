"use client";

import "./phase3-foundation.css";
import "./materials-source.css";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { RoomReadiness, StudyDocument, StudyRoom, Topic } from "@/lib/rooms";
import { MaterialsPanel } from "./materials-panel";
import { CoachPanel } from "./coach-panel";
import { QuizPanel } from "./quiz-panel";
import { CardsPanel } from "./cards-panel";
import { MasteryPanel } from "./mastery-panel";
import { ProgressPanel } from "./progress-panel";
import { WeakAreasPanel } from "./weak-areas-panel";
import { PracticeTestPanel } from "./practice-test-panel";
import { CramPanel } from "./cram-panel";
import { StudyPlanPanel } from "./study-plan-panel";
import { rankWeakAreas, summarizeCalibration, buildStudyPlan, type PracticeEvidence, type PlanEvent, type StudyAction } from "@/lib/study-planning";
import { RoomSettings } from "./room-settings";
import { StudyGuideDownloadButton } from "./study-guide-download-button";
import { ModeGlyph, type GlyphName } from "@/components/mode-glyph";
import { useRoomTheme } from "@/lib/room-theme";
import { HeaderSlots, ModeHeader } from "./mode-header";
import { useCollapsingTabBar } from "./use-collapsing-tab-bar";
import type { MascotState } from "@/components/studigo-mascot";
import { useCoachPreferences } from "./use-coach-preferences";
import { CompanionContext, CompanionSpot, useCompanionWindow } from "@/components/companion/companion";
import { recallLines, type Recall } from "@studigo/learning";

// Each mode's id doubles as its color tone (see [data-tone] in globals.css):
// Learn blueberry, Ask/Materials teal, Coach/Cram tangerine, Quiz dandelion,
// Flashcards grape, Practice test graphite, Mastery kiwi, Weak areas berry,
// Study plan indigo.
const MODES = [
  { id: "materials", name: "Materials", copy: "Everything this room knows.", sub: "Your files" },
  { id: "coach", name: "Coach", copy: "Ask, learn and practice in one place.", sub: "Practice and apply" },
  { id: "quiz", name: "Quiz", copy: "Practice exactly what is testable.", sub: "5 questions" },
  { id: "cards", name: "Flashcards", copy: "Drill the terms until they stick.", sub: "Drill terms", short: "Cards" },
  { id: "weak", name: "Weak areas", copy: "Where to focus next.", sub: "Focus next" },
  { id: "test", name: "Practice test", copy: "Rehearse the whole test.", sub: "Full length", short: "Test" },
  { id: "plan", name: "Study plan", copy: "A little each day.", sub: "Day by day", short: "Plan" },
  { id: "cram", name: "Cram mode", copy: "Make limited time count.", sub: "Short on time", short: "Cram" },
  { id: "mastery", name: "Mastery", copy: "Find weak spots before test day.", sub: "How ready" }
] as const;

type Mode = (typeof MODES)[number]["id"];
const foundationUi = process.env.NEXT_PUBLIC_STUDIGO_PHASE3_FOUNDATION_UI === "1";

/** The header's switch has narrow segments, so a few modes use a shorter name there. */
const headerName = (item: (typeof MODES)[number]) => ("short" in item ? item.short : item.name);

/** Ask and Learn now live inside Coach; older links and plan actions still resolve. */
type NavTarget = Mode | "ask" | "learn";

// Each page (group) has one color. It shows on the Studigo rail under the page header
// and on the page's dot in the selector, so you can tell which of the five you are on.
const GROUPS: Array<{name:string;icon:GlyphName;tone:string;modes:Mode[]}> = [
  {name:"Coach",icon:"coach",tone:"coach",modes:["coach"]},
  {name:"Practice",icon:"quiz",tone:"quiz",modes:["quiz","cards","test"]},
  {name:"Progress",icon:"mastery",tone:"mastery",modes:["mastery","weak"]},
  {name:"Plan",icon:"plan",tone:"plan",modes:["plan","cram"]},
  {name:"Materials",icon:"materials",tone:"materials",modes:["materials"]}
];

/** The five pages. Wide screens show it in the top bar beside the room title; phones get the bottom tab bar. */
function SectionNav({ current, onSelect, className, navRef }: { current: string; onSelect: (mode: Mode) => void; className?: string; navRef?: RefObject<HTMLElement | null> }) {
  return (
    <nav ref={navRef} className={className ? `studyGroups ${className}` : "studyGroups"} aria-label="Study Room sections">
      {GROUPS.map((group) => (
        <button key={group.name} type="button" data-tone={group.tone}
          aria-label={group.name} title={group.name}
          aria-current={current === group.name ? "page" : undefined}
          onClick={() => onSelect(group.modes[0])}>
          <span className="studyGroupIcon" aria-hidden="true"><ModeGlyph name={group.icon} size={24} /></span>
          <span className="studyGroupLabel">{group.name}</span>
        </button>
      ))}
    </nav>
  );
}

/** A longer topic name than this does not fit his speech bubble. */
const LONGEST_TOPIC_ALOUD = 60;

export function RoomWorkspace({
  room,
  documents,
  topics,
  readiness,
  initialMode,
  recall = null,
  initialTopicId,
  openSettings = false,
  play = false,
  evidence, planEvents, asOf,
  phase3Learn = false,
  explorePreview = false,
  phase3FoundationUi,
  companion3d = false
}: {
  room: StudyRoom;
  documents: StudyDocument[];
  topics: Topic[];
  readiness: RoomReadiness;
  initialMode?: string;
  /** The last thing the student did here. Null when Studigo is not remembering, or there is nothing to say. */
  recall?: Recall | null;
  /** The topic a link asks for. */
  initialTopicId?: string;
  openSettings?: boolean;
  /** Opened from the class map: one thing at a time, and back leads to the map. */
  play?: boolean;
  evidence: PracticeEvidence[];
  planEvents: PlanEvent[];
  asOf: number;
  phase3Learn?: boolean;
  /** Synthetic journal preview only, never enabled on authenticated room routes. */
  explorePreview?: boolean;
  /** Optional server-scoped override; omitted by development fixtures. */
  phase3FoundationUi?: boolean;
  /** STUDIGO_COMPANION_3D: Studigo is the 3D character here. */
  companion3d?: boolean;
}) {
  const router = useRouter();
  const coaching = useCoachPreferences(room);
  const foundationEnabled = phase3FoundationUi ?? foundationUi;
  const readyDocuments = documents.filter((document) => document.status === "ready" || document.status === "partial");
  const defaultMode: Mode = readyDocuments.length ? "coach" : "materials";
  const [mode, setMode] = useState<Mode>(
    MODES.some((item) => item.id === initialMode) ? (initialMode as Mode) : initialMode === "ask" || initialMode === "learn" ? "coach" : defaultMode
  );
  const [requestedChat, setRequestedChat] = useState<{ mode: "learn" | "coach"; nonce: number }>({
    mode: initialMode === "learn" ? "learn" : "coach",
    nonce: 0
  });
  const [coachView, setCoachView] = useState<"chat" | "topics">("chat");
  const [settingsOpen, setSettingsOpen] = useState(openSettings);
  const [settingsClosing, setSettingsClosing] = useState(false);
  const closeTimer = useRef(0);
  const surfaceRef = useRef<HTMLDivElement>(null);
  // The menu eases back up before it unmounts (wide screens only; phones close it at once).
  const closeSettings = useCallback(() => {
    if (closeTimer.current) return;
    const eased = window.matchMedia("(min-width: 701px) and (prefers-reduced-motion: no-preference)").matches;
    if (!eased) { setSettingsOpen(false); return; }
    setSettingsClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = 0;
      setSettingsOpen(false);
      setSettingsClosing(false);
    }, 190);
  }, []);
  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeSettings(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen, closeSettings]);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  // Wide screens scroll inside the room. Phones scroll the document on every
  // page except Coach, which pins its own chat to the viewport.
  useEffect(() => {
    if (surfaceRef.current) surfaceRef.current.scrollTop = 0;
    if (window.matchMedia("(max-width: 700px)").matches) window.scrollTo(0, 0);
  }, [mode, coachView]);
  const [theme] = useRoomTheme(room.id);
  const [chipHost, setChipHost] = useState<HTMLElement | null>(null);
  const [chipBarHost, setChipBarHost] = useState<HTMLElement | null>(null);
  const [mascotState, setMascotState] = useState<MascotState>("welcome");
  const slots = useMemo(() => ({ placement: "portal" as const, chipHost, chipBarHost, setMascot: setMascotState }), [chipHost, chipBarHost]);
  const [focusTopicId, setFocusTopicId] = useState<string | null>(initialTopicId ?? null);
  const [practiceTopicIds, setPracticeTopicIds] = useState<string[] | null>(null);

  const refresh = () => router.refresh();
  const areas = rankWeakAreas(topics, evidence, asOf);
  const calibration = summarizeCalibration(evidence);
  const plan = buildStudyPlan({ topics, areas, testDate: room.test_date, cardsDue: readiness.cardsDue, events: planEvents, now: asOf });
  const currentGroup = GROUPS.find(group => group.modes.includes(mode)) ?? GROUPS[0];
  const tabBarRef = useRef<HTMLElement>(null);
  useCollapsingTabBar(tabBarRef, mode);
  const currentMeta = MODES.find((item) => item.id === mode) ?? MODES[1];
  // The Coach chat draws its own header (its Coach/Learn switch and topic are chat state);
  // every other page shares the workspace header. Both end in the same Studigo rail.
  const coachFramed = mode === "coach" && readyDocuments.length > 0;
  const [cramStarted, setCramStarted] = useState(initialMode === "cram");
  // Studigo sits in his window on every page of the room, unless the learner sends him to his seat.
  const workspaceRef = useRef<HTMLDivElement>(null);
  const companion = useCompanionWindow({ roomId: room.id, workspaceRef, tone: mode, live: companion3d });
  const { thinking: companionThinking, tell: companionTell } = companion.api;
  // Said once, when the student walks in. He waits until he has landed in his window.
  const welcome = useRef(recall);
  useEffect(() => {
    const seen = welcome.current;
    if (!seen || seen.topic.length > LONGEST_TOPIC_ALOUD) return;
    const timer = window.setTimeout(() => {
      welcome.current = null;
      const { happened, next } = recallLines(seen, new Date());
      companionTell(`${happened} ${next}`);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [companionTell]);
  useEffect(() => { companionThinking(mascotState === "thinking"); }, [mascotState, companionThinking]);
  function navigate(target: NavTarget, topicId: string | null = null) {
    const nextMode: Mode = target === "ask" || target === "learn" ? "coach" : target;
    if (play && nextMode === "quiz") { router.push(`/app/rooms/${room.id}?mode=quiz${topicId ? `&topic=${topicId}` : ""}`); return; }
    if (target === "learn" || target === "ask" || target === "coach") {
      setRequestedChat((current) => ({ mode: target === "learn" ? "learn" : "coach", nonce: current.nonce + 1 }));
    }
    if (target === "learn" || target === "ask") setCoachView("chat");
    setFocusTopicId(topicId);
    setPracticeTopicIds(null);
    setMode(nextMode);
    if (nextMode === "cram") setCramStarted(true);
    // Preserve legitimate room URL state without reviving the retired Guided Learn gate.
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("mode", target);
    nextUrl.searchParams.delete("guided");
    window.history.replaceState(window.history.state, "", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
  }
  function startPlannedAction(action: StudyAction) { navigate(action.mode, action.topicId); }


  return (
    <div className="roomDevice" data-shell={theme} data-tone={theme} data-ui={foundationEnabled ? "phase3" : undefined}>
    <div className="roomWorkspace" data-tone={mode} data-companion={companion3d ? "live" : undefined} ref={workspaceRef}>
      <div className="topbarWrap">
      <header className="workspaceTopbar">
        <Link className="roomBackButton" href={play ? `/app/rooms/${room.id}` : "/app"} aria-label={play ? "Back to the map" : "All rooms"}>
          <span aria-hidden="true">{foundationEnabled ? "←" : "‹"}</span>
        </Link>
        <div className="workspaceTitle roomTitleBlock">
          <i className="roomGem roomGemLarge" data-tone={theme} aria-hidden="true" />
          <div>
            <span className="crumb">
              {[room.subject, room.course_name].filter(Boolean).join(" / ").toUpperCase() ||
                "STUDY ROOM"}
            </span>
            <strong title={room.title}>{room.title}</strong>
          </div>
        </div>
        {!play && <SectionNav className="topbarNav" current={currentGroup.name} onSelect={(next) => navigate(next)} />}
        <div className="topbarRight">
          {foundationEnabled ? <button type="button" className="sourceCount" onClick={() => navigate("materials")} aria-label={`Open Materials: ${readyDocuments.length} of ${documents.length} sources ready`}>
            {readyDocuments.length} of {documents.length} {documents.length === 1 ? "source" : "sources"} ready
          </button> : <span className="sourceCount" aria-label={`${readyDocuments.length} of ${documents.length} sources ready`}>
            {readyDocuments.length} of {documents.length}{" "}
            {documents.length === 1 ? "source" : "sources"} ready
          </span>}
          <StudyGuideDownloadButton roomId={room.id} />
          <button
            className="iconButton"
            type="button"
            onClick={() => (settingsOpen ? closeSettings() : setSettingsOpen(true))}
            aria-expanded={settingsOpen && !settingsClosing}
            aria-label="Room settings"
          >
            •••
          </button>
        </div>
      </header>

      {settingsOpen && <button className="roomSettingsBackdrop" type="button" aria-label="Close room settings" onClick={closeSettings} />}
      {settingsOpen && <RoomSettings room={room} companion3d={companion3d} onClose={closeSettings} closing={settingsClosing} />}
      </div>

      {!play && <div className="studyNavigation">
        <SectionNav navRef={tabBarRef} current={currentGroup.name} onSelect={(next) => navigate(next)} />
      </div>}

      {!coachFramed && (
        <ModeHeader
          groupName={currentGroup.name}
          frameTone={currentGroup.tone}
          modes={currentGroup.modes.map((id) => MODES.find((item) => item.id === id)!).map((item) => ({ id: item.id, name: headerName(item), sub: item.sub }))}
          current={mode}
          onSelect={(id) => navigate(id as Mode)}
          title={currentMeta.name}
          sub={currentMeta.copy}
          mascot={mascotState}
          chipRef={setChipHost}
          chipBarRef={setChipBarHost}
        />
      )}

      <CompanionContext.Provider value={companion.api}>
      <HeaderSlots.Provider value={slots}>
      <div ref={surfaceRef} className={coachFramed ? "modeSurface modeSurfaceFramed" : "modeSurface"} data-layout={coachFramed ? "lessons" : undefined}>
        {currentGroup.name === "Practice" && <CompanionSpot />}
        {mode === "materials" && (
          <MaterialsPanel roomId={room.id} documents={documents} topics={topics} onChanged={refresh} phase3FoundationUi={foundationEnabled} />
        )}
        {mode === "coach" && (
          <CoachPanel
            coaching={coaching}
            roomId={room.id}
            recall={recall}
            readyCount={readyDocuments.length}
            topics={topics}
            areas={areas}
            onOpenMaterials={() => setMode("materials")}
            onOpenPractice={(topicIds) => { navigate("quiz", topicIds.length === 1 ? topicIds[0] : null); setPracticeTopicIds(topicIds); }}
            view={coachView}
            onViewChange={setCoachView}
            focusTopicId={focusTopicId}
            onClearFocus={() => setFocusTopicId(null)}
            onTopicsChanged={refresh}
            phase3Learn={phase3Learn}
            explorePreview={explorePreview}
            requestedChat={requestedChat}
          />
        )}
        {mode === "quiz" && (
          <QuizPanel key={focusTopicId ?? practiceTopicIds?.join() ?? "all"}
            phase3Ui={foundationEnabled}
            roomId={room.id}
            topics={topics}
            hasMaterials={readyDocuments.length > 0}
            initialTopicIds={focusTopicId ? [focusTopicId] : practiceTopicIds}
            onGraded={refresh}
          />
        )}
        {mode === "cards" && (
          <CardsPanel key={focusTopicId ?? "all"}
            initialTopicId={focusTopicId}
            roomId={room.id}
            topics={topics}
            hasMaterials={readyDocuments.length > 0}
            onReviewed={refresh}
          />
        )}
        {mode === "mastery" && topics.some((topic) => topic.canonical?.profile) && (
          <ProgressPanel topics={topics} areas={areas} readiness={readiness} calibration={calibration}
            onStudy={(next, topicId) => navigate(next, topicId)} onOpenMaterials={() => navigate("materials")} />
        )}
        {mode === "mastery" && !topics.some((topic) => topic.canonical?.profile) && (
          <MasteryPanel
            onOpenMaterials={()=>navigate("materials")}
            calibration={calibration}
            topics={topics}
            readiness={readiness}
            areas={areas}
            onPractice={(topicId) => {
              navigate("quiz", topicId);
            }}
          />
        )}
        {mode === "weak" && <WeakAreasPanel areas={areas} onStudy={(next,id)=>navigate(next,id)}/>}
        {mode === "test" && <PracticeTestPanel roomId={room.id} topicCount={topics.length} topics={topics} onGraded={refresh} onReviewTopic={id=>navigate("learn",id)}/>}
        {mode === "plan" && <StudyPlanPanel roomId={room.id} days={plan} testDate={room.test_date} hasTopics={topics.length>0} asOf={asOf} onOpenMaterials={()=>navigate("materials")} onStart={startPlannedAction} onChanged={refresh} onSetDate={()=>setSettingsOpen(true)}/>}
        {(mode === "cram" || cramStarted) && <div hidden={mode!=="cram"}><CramPanel phase3Ui={foundationEnabled} roomId={room.id} topics={topics} areas={areas} testDate={room.test_date} onChanged={refresh}/></div>}

      </div>
      </HeaderSlots.Provider>
      </CompanionContext.Provider>
      <div className="cmpHost" ref={companion.hostRef} />
    </div>
    </div>
  );
}
