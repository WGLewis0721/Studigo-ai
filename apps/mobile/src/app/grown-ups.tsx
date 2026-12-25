import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { doorQuestion, isDoorAnswer } from "@/components/grown-ups/door-check";
import { CHOICES_KEY, DAY_NAMES, DEFAULT_CHOICES, KIND_WORDS, MINUTE_CHOICES, parseChoices, planFor, testDay, toggleDay, type PlanChoices } from "@/components/grown-ups/plan-choices";
import { DELETE_WORDS, hasPassword } from "@/lib/delete-account";
import type { ClassReport } from "@/lib/grown-ups-report";
import type { GrownUpsFacts } from "@/lib/grown-ups-store";
import { useFacts } from "~/lib/facts";
import { dropPacksOf, keepPack, sharePack, usePacks } from "~/lib/packs";
import { supabase, useSession } from "~/lib/session";
import { play } from "~/studigo/him";
import { DayPicker } from "~/ui/day-picker";
import { Body, Key, Round, Sky, Tablet, Title } from "~/ui/kit";
import { Sheet } from "~/ui/sheet";
import { C, F, useScreen } from "~/ui/theme";

const OPEN_FOR = 15 * 60_000;
let openUntil = 0;

/** The parents' side: what their child can do, the plan, and the account. Plain words, and nothing a child needs. */
export default function GrownUps() {
  const [open, setOpen] = useState(() => Date.now() < openUntil);
  return open ? <Inside /> : <Door onPass={() => { openUntil = Date.now() + OPEN_FOR; setOpen(true); }} />;
}

function Page({ children, top }: { children: ReactNode; top?: ReactNode }) {
  const { safe } = useScreen(), router = useRouter();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Sky />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: safe.top + 10, paddingBottom: 8 }}><Round icon="back" label="Back to the island" sound="next" onPress={() => router.dismissTo("/")} />{top}</View>
      {children}
    </KeyboardAvoidingView>
  );
}

function Door({ onPass }: { onPass: () => void }) {
  const { safe, grow } = useScreen(), [question, setQuestion] = useState(() => doorQuestion()), [typed, setTyped] = useState(""), [missed, setMissed] = useState(false);
  function answer() {
    if (isDoorAnswer(question, typed)) return onPass();
    setMissed(true); setTyped(""); setQuestion(doorQuestion(Math.random, question.answer));
  }
  return (
    <Page>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 16, paddingBottom: safe.bottom + 20 }}>
        <Tablet style={{ width: "100%", maxWidth: 460 * grow, gap: 14 }}>
          <Title>Grown-ups only, for a moment</Title>
          <Body>This keeps children from wandering in. It stays open for 15 minutes.</Body>
          <Body firm size={19}>{question.prompt}</Body>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <TextInput accessibilityLabel={question.prompt} value={typed} onChangeText={setTyped} keyboardType="number-pad" inputMode="numeric" maxLength={4} autoFocus returnKeyType="done" onSubmitEditing={answer}
              style={{ flex: 1, minWidth: 0, minHeight: 60 * grow, paddingHorizontal: 16, borderRadius: 16, borderWidth: 3, borderColor: C.stoneLip, backgroundColor: "#fffdf6", fontFamily: F.name, fontSize: 22 * grow, color: C.ink }} />
            <Key label="Open" disabled={!typed.trim()} onPress={answer} />
          </View>
          {missed && <Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16 * grow, color: "#8c2f0b" }}>Not quite. Here is a new one.</Text>}
        </Tablet>
      </ScrollView>
    </Page>
  );
}

const TABS = ["Progress", "Plan", "Account"] as const;
function Inside() {
  const { safe, wide, roomy, grow } = useScreen(), { data, failed, reload } = useFacts<GrownUpsFacts>("/api/v1/grown-ups"), [tab, setTab] = useState<(typeof TABS)[number]>("Progress");
  const tabs = (
    <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 4, maxWidth: 520 * grow, marginHorizontal: "auto", padding: 4, borderRadius: 18, backgroundColor: "rgba(31,17,71,0.62)" }}>
      {TABS.map((name) => (
        <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: tab === name }} onPress={() => { play("tap"); setTab(name); }} style={{ flex: 1, minHeight: 44 * grow, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: tab === name ? C.cream : "transparent" }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: F.name, fontSize: 17 * grow, color: tab === name ? C.ink : C.cream }}>{name}</Text>
        </Pressable>
      ))}
    </View>
  );
  return (
    <Page top={tabs}>
      <ScrollView key={tab} contentContainerStyle={{ flexGrow: 1, alignItems: "center", padding: 14, paddingTop: 8, paddingBottom: safe.bottom + 24 }}>
        <View style={{ width: "100%", maxWidth: wide && roomy ? 1080 : 640 * grow, gap: 16 }}>
          {tab === "Account" ? <Account remembers={data?.remembers ?? false} retention={data?.retention ?? null} rooms={failed ? [] : data?.rooms ?? []} onChanged={() => void reload()} />
            : !data ? <Tablet style={{ gap: 14, alignItems: "center" }}>{failed ? <><Body>Can't reach Studigo right now. Check the internet and try again.</Body><Key label="Try again" tone="gem" onPress={() => void reload()} /></> : <ActivityIndicator accessibilityLabel="Loading" color={C.gemLip} size="large" />}</Tablet>
            : <>
              {failed && <Body firm color={C.cream}>No internet right now. This is how it looked last time.</Body>}
              {tab === "Progress" ? <Progress {...data} /> : <Plan {...data} onChanged={() => void reload()} />}
            </>}
        </View>
      </ScrollView>
    </Page>
  );
}

const GROUPS: { of: "slipped" | "alone" | "kept" | "withHelp" | "tried" | "notStarted" | "pagesMissing"; title: string; note?: string }[] = [
  { of: "slipped", title: "Slipped", note: "Had it, then it slipped. It can come back." },
  { of: "alone", title: "Done on their own" }, { of: "kept", title: "Still known after a night away" }, { of: "withHelp", title: "Only with help so far" },
  { of: "tried", title: "Started, not there yet" }, { of: "notStarted", title: "Not started yet" }, { of: "pagesMissing", title: "Pages missing", note: "Add these class files again to keep going." }
];

function Progress({ report: { tonight, classes, howKnown } }: GrownUpsFacts) {
  const { wide, roomy } = useScreen(), two = wide && roomy;
  if (!classes.length) return <Tablet><Body>No classes yet. Make one with your child, and this page fills in.</Body></Tablet>;
  return (
    <View style={{ flexDirection: two ? "row" : "column", alignItems: two ? "flex-start" : "stretch", gap: 16 }}>
      <Tablet style={{ flex: two ? 0.8 : undefined, gap: 8 }}>
        <Body firm size={16} color={C.gemLip}>Tonight</Body>
        <Title size={24}>{tonight?.suggestion ?? "Nothing is due or slipping tonight."}</Title>
        {tonight && <Body>{tonight.reason}</Body>}
        <Body size={15} color={C.soft} style={{ marginTop: 6 }}>{howKnown}</Body>
      </Tablet>
      <View style={{ flex: two ? 1.2 : undefined, gap: 16 }}>{classes.map((klass) => <ClassCard key={klass.roomId} klass={klass} />)}</View>
    </View>
  );
}
function ClassCard({ klass }: { klass: ClassReport }) {
  const shown = klass.state === "read" || klass.state === "nothing_practiced" ? GROUPS.filter(({ of }) => klass[of].length) : [];
  return (
    <Tablet style={{ gap: 14 }}>
      <Title size={22}>{klass.title}</Title>
      {klass.message && <Body>{klass.message}</Body>}
      {shown.map(({ of, title, note }) => (
        <View key={of} style={{ gap: 2 }}>
          <Body firm>{title}</Body>
          {note && <Body size={15} color={C.soft}>{note}</Body>}
          {klass[of].map((topic) => <Body key={topic.topicId}>{topic.title}</Body>)}
        </View>
      ))}
    </Tablet>
  );
}

const Pick = ({ label, spoken, on, grid = false, onPress }: { label: string; spoken?: string; on: boolean; /** Four to a row, lined up. */ grid?: boolean; onPress: () => void }) => {
  const { grow } = useScreen();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={spoken ?? label} onPress={() => { play("pick"); onPress(); }} style={{ minHeight: 46 * grow, flexGrow: grid ? 0 : 1, flexBasis: grid ? "23%" : undefined, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, borderRadius: 14, borderWidth: 2, borderColor: on ? C.gemLip : C.stoneLip, backgroundColor: on ? C.gem : "#fffdf6" }}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: F.firm, fontSize: 16 * grow, color: C.ink }}>{label}</Text>
    </Pressable>
  );
};

/** The plan until the test, worked out on the phone with the website's own rules. */
function Plan({ rooms, now, onChanged }: GrownUpsFacts & { onChanged: () => void }) {
  const { wide, roomy, height } = useScreen(), two = wide && roomy, router = useRouter(), { packs, reload } = usePacks();
  const [roomId, setRoomId] = useState(rooms[0]?.id), [choices, setChoices] = useState<PlanChoices>(DEFAULT_CHOICES), [dating, setDating] = useState(false), [busy, setBusy] = useState<"save" | "share" | null>(null), [told, setTold] = useState<{ line: string; bad: boolean } | null>(null);
  useEffect(() => { void AsyncStorage.getItem(CHOICES_KEY).then((kept) => setChoices(parseChoices(kept))).catch(() => undefined); }, []);
  const room = rooms.find(({ id }) => id === roomId) ?? rooms[0], plan = useMemo(() => planFor(room, choices, now, -new Date().getTimezoneOffset()), [room, choices, now]);
  if (!room) return <Tablet><Body>No classes yet. Make one with your child, and a plan appears here.</Body></Tablet>;

  const change = (next: PlanChoices) => { setChoices(next); setTold(null); void AsyncStorage.setItem(CHOICES_KEY, JSON.stringify(next)).catch(() => undefined); };
  async function run(what: "save" | "share", work: () => Promise<void>, line: string | null) {
    setBusy(what); setTold(null);
    try { await work(); if (line) setTold({ line, bad: false }); } catch (error) { setTold({ line: error instanceof Error && error.message ? error.message : "That didn't work. Try again.", bad: true }); }
    setBusy(null);
  }
  async function setDate(testDate: string | null) {
    setDating(false);
    await run("save", async () => {
      const response = await fetch(`/api/v1/rooms/${room!.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ testDate }) });
      if (!response.ok) throw new Error("The test date was not saved. Try again.");
      onChanged();
    }, null);
  }
  const saved = packs?.find((pack) => pack.roomId === room.id), last = plan ? plan.sessions.length - 1 : -1;

  return (
    <View style={{ flexDirection: two ? "row" : "column", alignItems: two ? "flex-start" : "stretch", gap: 16 }}>
      <Tablet style={{ flex: two ? 0.9 : undefined, gap: 16 }}>
        {rooms.length > 1 && <View style={{ gap: 8 }}><Body firm>Class</Body><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{rooms.map(({ id, title }) => <Pick key={id} label={title} on={id === room.id} onPress={() => { setRoomId(id); setTold(null); }} />)}</View></View>}
        <View style={{ gap: 8 }}>
          <Body firm>Test day</Body>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Body style={{ flex: 1 }}>{room.testDate ? testDay(room.testDate) : "Not set, so this covers the next two weeks."}</Body>
            <Key size="small" tone="stone" label={room.testDate ? "Change" : "Set it"} spoken={room.testDate ? "Change the test day" : "Set the test day"} onPress={() => setDating(true)} />
          </View>
        </View>
        <View style={{ gap: 8 }}><Body firm>Study on</Body><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{DAY_NAMES.map((name, day) => <Pick key={name} grid label={name.slice(0, 3)} spoken={name} on={choices.days.includes(day)} onPress={() => change({ ...choices, days: toggleDay(choices.days, day) })} />)}</View></View>
        <View style={{ gap: 8 }}><Body firm>Minutes a session</Body><View style={{ flexDirection: "row", gap: 8 }}>{MINUTE_CHOICES.map((minutes) => <Pick key={minutes} label={String(minutes)} spoken={`${minutes} minutes`} on={choices.minutes === minutes} onPress={() => change({ ...choices, minutes })} />)}</View></View>
        <View style={{ gap: 14 }}>
          <Key wide label={busy === "save" ? "Saving" : saved ? "Save the new plan offline" : "Save for offline"} disabled={busy !== null || !plan} onPress={() => void run("save", async () => { await keepPack(room.id, choices); await reload(); }, "Saved. It opens with no internet.")} />
          {Platform.OS !== "android" && <Key wide size="small" tone="stone" label={busy === "share" ? "Making it" : "Print or share"} disabled={busy !== null || !plan} onPress={() => void run("share", () => sharePack(room.id, room.title, choices), null)} />}
          {told && <Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16, lineHeight: 22, color: told.bad ? "#8c2f0b" : C.gemLip }}>{told.line}</Text>}
          {saved && <Key wide size="small" tone="stone" label="Open the saved pack" onPress={() => router.push({ pathname: "/pack", params: { room: room.id } })} />}
        </View>
      </Tablet>

      <Tablet style={{ flex: two ? 1.1 : undefined, gap: 16 }}>
        <Title size={22}>The plan until the test</Title>
        {!plan ? <Body>This class's history could not be read, so there is no plan yet.</Body> : <>
          {plan.sessions.length === 0 && plan.misses.length === 0 && <Body>Nothing to plan yet. Topics appear once a class file has been read.</Body>}
          {plan.sessions.map((session, i) => (
            <View key={session.date} style={{ gap: 2 }}>
              <Body firm>{session.label}<Text style={{ fontFamily: F.read, color: C.soft }}>{`  ${session.minutes} min`}</Text></Body>
              {room.testDate !== null && i === last && session.steps.every(({ kind }) => kind === "remember") && <Body size={15} color={C.soft}>A light look back before the test. No new work.</Body>}
              {session.steps.map((step, j) => <Body key={j}>{KIND_WORDS[step.kind]}: {step.title}</Body>)}
            </View>
          ))}
          {plan.misses.length > 0 && <View style={{ gap: 2 }}><Body firm>Does not fit on these days</Body><Body size={15} color={C.soft}>Pick another day, or a longer session, to fit them in.</Body>{plan.misses.map((miss) => <Body key={miss.topicId}>{miss.title}</Body>)}</View>}
        </>}
      </Tablet>

      <Sheet open={dating} onClose={() => setDating(false)} label="Test day">
        <Title size={22}>When is the test?</Title>
        <ScrollView style={{ maxHeight: height * 0.6 }}><DayPicker value={room.testDate} onPick={(day) => void setDate(day)} /></ScrollView>
        {room.testDate && <Key size="small" tone="stone" label="No test day" onPress={() => void setDate(null)} />}
      </Sheet>
    </View>
  );
}

function Account({ remembers, retention, rooms, onChanged }: { remembers: boolean; retention: string | null; rooms: GrownUpsFacts["rooms"]; onChanged: () => void }) {
  const { grow } = useScreen(), session = useSession(), router = useRouter(), { packs } = usePacks();
  return (
    <Tablet style={{ width: "100%", maxWidth: 560 * grow, alignSelf: "center", gap: 14 }}>
      <Title size={22}>Account</Title>
      <Body>Signed in as {session?.user.email ?? "your account"}. Everything your child does here is saved to this account, so it is the same on the website.</Body>
      {retention && <Body firm>{retention}</Body>}
      <Body>Studigo only asks about pages from your child's own classes. He never shows ads, and nothing is sold on your child's screens.</Body>
      {remembers && <Key wide size="small" tone="stone" label="What Studigo remembers" onPress={() => router.push("/about-me")} />}
      {Boolean(packs?.length) && <Key wide size="small" tone="stone" label="Saved study packs" onPress={() => router.push("/pack")} />}
      {rooms.length > 0 && <RemoveClass rooms={rooms} onChanged={onChanged} />}
      <Key wide size="small" tone="stone" label="Sign out" onPress={() => { openUntil = 0; void supabase.auth.signOut({ scope: "local" }); }} />
      {session && <DeleteAccount password={hasPassword(session.user)} />}
    </Tablet>
  );
}

function RemoveClass({ rooms, onChanged }: { rooms: GrownUpsFacts["rooms"]; onChanged: () => void }) {
  const { height } = useScreen(), [asking, setAsking] = useState(false), [room, setRoom] = useState<{ id: string; title: string } | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState(false);
  function close() { if (busy) return; setAsking(false); setRoom(null); setProblem(false); }
  async function go({ id }: { id: string }) {
    setBusy(true); setProblem(false);
    const response = await fetch(`/api/v1/rooms/${id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!response?.ok && response?.status !== 404) return setProblem(true);
    await dropPacksOf(id).catch(() => undefined);
    setAsking(false); setRoom(null); onChanged();
  }
  return (
    <>
      <Key wide size="small" tone="stone" label="Remove a class" onPress={() => { setRoom(rooms.length === 1 ? rooms[0] : null); setAsking(true); }} />
      <Sheet open={asking} onClose={close} label="Remove a class">
        <Title size={22}>{room ? `Remove ${room.title}?` : "Which class?"}</Title>
        {room ? (
          <>
            <Body>Its files, answers and gems go with it, here and on the website. It can't be undone.</Body>
            {problem && <Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16, color: "#8c2f0b" }}>The class was not removed. Try again.</Text>}
            <Key wide size="small" tone="gem" label="Keep it" disabled={busy} onPress={close} />
            <Key wide size="small" tone="stone" label={busy ? "Removing" : "Remove it"} disabled={busy} onPress={() => void go(room)} />
          </>
        ) : <ScrollView style={{ maxHeight: height * 0.5 }} contentContainerStyle={{ gap: 12, paddingBottom: 6 }}>{rooms.map((one) => <Key key={one.id} wide size="small" tone="stone" label={one.title} onPress={() => setRoom(one)} />)}</ScrollView>}
      </Sheet>
    </>
  );
}

function DeleteAccount({ password }: { password: boolean }) {
  const { grow } = useScreen(), [asking, setAsking] = useState(false), [typed, setTyped] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  function close() { if (busy) return; setAsking(false); setTyped(""); setProblem(null); }
  async function go() {
    if (busy || (password && !typed)) return;
    setBusy(true); setProblem(null);
    const response = await fetch("/api/v1/account", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: typed }) }).catch(() => null);
    if (response?.ok) { openUntil = 0; setAsking(false); await supabase.auth.signOut({ scope: "local" }); return; }
    const { error } = await response?.json().catch(() => ({})) as { error?: string } ?? {};
    setProblem(error ?? DELETE_WORDS.failed); setBusy(false);
  }
  return (
    <>
      <Key wide size="small" tone="stone" label="Delete this account" onPress={() => setAsking(true)} />
      <Sheet open={asking} onClose={close} label="Delete this account">
        <Title size={22}>Delete this account?</Title>
        <Body>{DELETE_WORDS.what}</Body>
        {password && (
          <View style={{ gap: 6 }}>
            <Body firm>{DELETE_WORDS.password}</Body>
            <TextInput accessibilityLabel={DELETE_WORDS.password} value={typed} onChangeText={setTyped} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" textContentType="password" editable={!busy}
              style={{ minHeight: 56 * grow, paddingHorizontal: 16, borderRadius: 16, borderWidth: 3, borderColor: C.stoneLip, backgroundColor: "#fffdf6", fontFamily: F.read, fontSize: 18 * grow, color: C.ink }} />
          </View>
        )}
        {problem && <Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16 * grow, color: "#8c2f0b" }}>{problem}</Text>}
        <Key wide size="small" tone="gem" label="Keep it" disabled={busy} onPress={close} />
        <Key wide size="small" tone="stone" label={busy ? "Deleting" : "Delete everything"} disabled={busy || (password && !typed)} onPress={() => void go()} />
      </Sheet>
    </>
  );
}
