import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { HINT, movesFor, newsFor, spokenTable, starters, tableOf, wipeMs, type Move } from "@/lib/coach-talk";
import { NEW_LINE, mathKeys, pressKey, type MathKey } from "@/lib/math-keys";
import { useCoachTalk } from "@/lib/use-coach-talk";
import { useClass, type ClassFacts } from "~/lib/facts";
import { hush, play, readAlong, useHim } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { Body, Key, Plate, Round, Says, Sky, SoundKey, Tablet, Title } from "~/ui/kit";
import { Listen } from "~/ui/listen";
import { Choice } from "~/ui/question";
import { Reply } from "~/ui/reply";
import { Sheet } from "~/ui/sheet";
import { C, F, useScreen } from "~/ui/theme";
import { useTyping } from "~/ui/typing";
import { Waiting } from "~/ui/waiting";

/** Asking Studigo, one exchange at a time: what they said, what he says, and what can be tapped next. */
export default function TalkScreen() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>(), { data, failed, reload } = useClass(roomId);
  return data?.ask ? <Talk roomId={roomId} title={data.title} ask={data.ask} /> : <Waiting failed={failed} onRetry={() => void reload()} />;
}

function Talk({ roomId, title, ask: { topic, ready, about, recall } }: { roomId: string; title: string; ask: ClassFacts["ask"] }) {
  const { phase, talk, open, went, fresh, failure, say, again, startOver } = useCoachTalk({ roomId, about, recall }), router = useRouter(), { height, safe, wide, roomy, short, grow } = useScreen();
  const [text, setText] = useState(""), [toldId, setToldId] = useState<string | null>(null), [showSource, setShowSource] = useState(false), [slow, setSlow] = useState(false), [hinting, setHinting] = useState(false), [looking, setLooking] = useState(false);
  const blurt = useHim((him) => him.words), typing = useTyping(), still = useReducedMotion(), scroll = useRef<ScrollView>(null), small = typing && !roomy, size = roomy ? 22 : 18;

  const now = talk.at(-1) ?? null, earlier = talk.slice(0, -1), waiting = phase === "waiting", reply = now?.reply ?? null;
  // While he thinks, the question he asked stays where it was.
  const last = reply ?? earlier.at(-1)?.reply ?? null;
  const table = useMemo(() => last ? tableOf(last.content, open) : null, [last, open]), spoken = useMemo(() => table ? spokenTable(table) : "", [table]);
  const told = !reply || !fresh || toldId === reply.id, news = reply && fresh ? newsFor(went, table) : null, right = news === "correct", missed = news === "wrong" || news === "cardMiss";
  const moves = reply && table ? movesFor(table) : { go: null, quiet: [] }, starting = phase !== "opening" && !now, idle = !waiting && !failure && Boolean(reply) && !open && !moves.go && !table?.math;
  const entry = table?.math?.view.entry ? table.math.view : null, pages = reply?.citations ?? [];

  const finish = () => { hush(); if (reply) setToldId(reply.id); };
  useEffect(() => {
    setShowSource(false);
    // the newest line of work is at the bottom, and everything else he says starts at the top
    const place = setTimeout(() => table?.math?.view.lines.length ? scroll.current?.scrollToEnd({ animated: false }) : scroll.current?.scrollTo({ y: 0, animated: false }), 40);
    if (!reply || !fresh) return () => clearTimeout(place);
    play(right ? "right" : missed ? "notYet" : "pop");
    if (still) { setToldId(reply.id); return () => clearTimeout(place); }
    readAlong(spoken, 1);
    const timer = setTimeout(finish, wipeMs(spoken));
    return () => { clearTimeout(place); clearTimeout(timer); hush(); };
  }, [reply?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each reply
  useEffect(() => {
    if (!waiting) { setHinting(false); return; }
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 9_000);
    return () => clearTimeout(timer);
  }, [waiting]);

  const bag = () => router.push({ pathname: "/class/[roomId]/bag", params: { roomId } });
  const map = () => router.dismissTo({ pathname: "/class/[roomId]", params: { roomId } });
  function send(words: string) {
    if (waiting || phase === "opening" || !words.trim()) return;
    Keyboard.dismiss(); // so the answer has the whole screen
    setHinting(words === HINT.send); setText(""); say(words);
  }
  const quiet = (move: Move) => <Key key={move.label} size="small" tone="stone" label={move.label} onPress={() => send(move.send)} style={{ flexGrow: 1 }} />;

  if (!ready) return (
    <Page title={title} onBack={map}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 20, padding: 20 }}>
        <Studigo pose="read" width={260} height={210} />
        <Says tail="up">I need something to read first. Then you can ask me anything about it.</Says>
        <Key size="big" slant label="Add a page" onPress={bag} />
      </View>
    </Page>
  );

  // before the first question there is only the sky above him, so he fills it
  const tall = short ? 116 : wide ? Math.min(420, height * 0.4) : starting ? Math.min(430, height * 0.33) : roomy ? Math.min(330, height * 0.27) : 186;
  const him = (
    <View style={{ flexDirection: wide ? "column-reverse" : "row", alignItems: wide ? "center" : "flex-end", gap: wide ? 14 : 4, marginBottom: wide ? 0 : -20 }}>
      <Studigo pose={waiting ? "read" : right ? "celebrate" : starting ? "wave" : "center"} width={tall * (wide ? 1.3 : 1.05)} height={tall * (wide ? 1.15 : 1)} framing="stage" thinking={waiting} working={Boolean(open) && !waiting} company={open && !waiting ? `${reply?.id}:${text.length}` : null} news={waiting && hinting ? "hintOpened" : news} />
      {blurt ? <Says tail="none" most={220} style={{ flexShrink: 1, marginBottom: wide ? 0 : tall * 0.3 }}>{blurt}</Says> : now?.said ? (
        <View accessible accessibilityLabel={`You said: ${now.said}`} style={{ flexShrink: 1, marginLeft: wide ? 0 : "auto", marginBottom: wide ? 0 : tall * 0.28, maxWidth: 420, paddingVertical: 10, paddingHorizontal: 15, borderRadius: 20, borderBottomRightRadius: 6, borderWidth: 3, borderColor: C.gemLip, backgroundColor: "#c9f5ec" }}>
          <Text numberOfLines={short ? 2 : 4} style={{ fontFamily: F.firm, fontSize: 17 * grow, lineHeight: 22 * grow, color: C.ink }}>{now.said}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Page title={title} onBack={map} onEarlier={earlier.length ? () => setLooking(true) : undefined}>
        <View style={{ flex: 1, flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "stretch", justifyContent: "flex-end", gap: wide ? 24 : 0, width: "100%", maxWidth: wide ? 1120 : 620 * grow, alignSelf: "center", paddingHorizontal: 14, paddingBottom: typing ? 8 : safe.bottom + 10 }}>
          {!small && (wide ? <View style={{ flex: 0.8, alignItems: "center" }}>{him}</View> : him)}
          <View style={{ flexShrink: 1, flex: wide ? 1 : undefined, maxHeight: wide ? "100%" : undefined, gap: 12 }}>
            {phase !== "opening" && (
              <Tablet style={{ flexShrink: 1, minHeight: 90, padding: 0, overflow: "hidden" }}>
                <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: roomy ? 24 : 18, paddingBottom: 12 }}>
                  <Pressable accessible={false} disabled={told} onPress={finish}>
                    {starting && <><Title>Stuck on something?</Title><Body style={{ marginTop: 6 }}>Ask me. I look in your pages first, and I never guess.</Body></>}
                    {!reply && !starting && (
                      <View style={{ gap: 14 }}>
                        {waiting && <Thinking words={slow ? "Still looking. I want to get this one right." : null} />}
                        {failure && <Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: size, lineHeight: size * 1.4, color: C.ink }}>{failure.line}</Text>}
                        {table && (table.question || table.math) && <Reply size={size} busy table={{ ...table, words: "", combo: null, math: table.math && { view: table.math.view, words: "" } }} />}
                      </View>
                    )}
                    {reply && table && <Telling key={reply.id} on={!told} ms={wipeMs(spoken)}><View accessibilityLiveRegion="polite"><Reply size={size} table={table} current busy={waiting || !told} onSend={send} /></View></Telling>}
                  </Pressable>
                  {reply && told && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 16, marginTop: 14 }}>
                      <Listen key={reply.id} text={spoken} />
                      {pages.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showSource }} onPress={() => setShowSource(!showSource)} style={{ minHeight: 48, justifyContent: "center" }}><Text style={{ fontFamily: F.firm, fontSize: 16, color: C.gemLip }}>{showSource ? "Hide the page" : "Where it says so"}</Text></Pressable>}
                    </View>
                  )}
                  {showSource && pages.map((page, i) => <Body key={i} color={C.soft}>{page.documentName}{page.pageNumber ? `, ${page.pageLabel ?? "page"} ${page.pageNumber}` : ""}</Body>)}
                </ScrollView>
              </Tablet>
            )}

            {!waiting && told && !(small && !failure) && (
              <View style={{ gap: 10 }}>
                {failure?.again && <Key size="big" slant wide tone="gem" label="Try again" onPress={again} />}
                {(starting || idle) && starters(topic).map((move, i) => <Key key={move.label} wide tone={i ? "stone" : "gem"} label={move.label} onPress={() => send(move.send)} />)}
                {!failure && table?.choices.map((choice) => <Choice key={choice} button badge={choice[0]} name={choice.slice(3)} onPress={() => send(choice)} />)}
                {moves.go && <Key size="big" slant wide label={moves.go.label} onPress={() => send(moves.go!.send)} style={{ marginHorizontal: 8 }} />}
                {(moves.quiet.length > 0 || table?.missing) && !failure && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {moves.quiet.map(quiet)}
                    {reply && table?.missing && <Key size="small" tone="stone" label="Add a page" onPress={bag} style={{ flexGrow: 1 }} />}
                  </View>
                )}
              </View>
            )}

            <Ask value={text} onChange={setText} onSend={() => { play("tap"); send(text); }} off={waiting || phase === "opening"} math={entry ? { variable: entry.variable } : null} keys={roomy || typing}
              hint={entry ? entry.stage === "fix" ? "Type the problem" : "Type your next line" : open ? "Your answer" : starting ? "Ask me anything" : "Ask me more"} name={entry ? entry.stage === "fix" ? "Type the problem from your page" : "Your next line of work" : open ? "Your answer" : "Ask Studigo"} />
          </View>
        </View>
      </Page>

      <Sheet open={looking} onClose={() => setLooking(false)} label="Earlier">
        <Title>Earlier</Title>
        <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={{ gap: 24 }}>
          {earlier.map((exchange) => (
            <View key={exchange.id} style={{ gap: 6 }}>
              {exchange.said ? <Text style={{ fontFamily: F.firm, fontSize: 17 * grow, lineHeight: 23 * grow, color: C.gemLip }}>{exchange.said}</Text> : null}
              {exchange.reply && <Reply size={17 * grow} table={tableOf(exchange.reply.content, null)} />}
            </View>
          ))}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Key tone="gem" label="Back" onPress={() => setLooking(false)} style={{ flex: 1 }} />
          <Key tone="stone" label="Start over" onPress={() => { setLooking(false); startOver(); }} style={{ flex: 1 }} />
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}

function Page({ title, onBack, onEarlier, children }: { title: string; onBack: () => void; onEarlier?: () => void; children: ReactNode }) {
  const { safe } = useScreen();
  return (
    <View style={{ flex: 1 }}>
      <Sky dim={0.5} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 14, paddingTop: safe.top + 10, paddingBottom: 6 }}>
        <Round icon="back" label="Back to the map" sound="next" onPress={onBack} />
        {onEarlier ? <Pressable accessibilityRole="button" onPress={() => { play("tap"); onEarlier(); }} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 20, borderRadius: 24, borderWidth: 2, borderColor: "rgba(255,246,227,0.3)", backgroundColor: "rgba(31,17,71,0.62)" }}><Text style={{ fontFamily: F.firm, fontSize: 17, color: C.cream }}>Earlier</Text></Pressable> : <Plate size={17} style={{ flexShrink: 1 }}>{title}</Plate>}
        <SoundKey />
      </View>
      {children}
    </View>
  );
}

/** He says it from the top down while his mouth moves. A tap shows the rest. */
function Telling({ on, ms, children }: { on: boolean; ms: number; children: ReactNode }) {
  const [high, setHigh] = useState(0), t = useSharedValue(on ? 0 : 1);
  useEffect(() => { t.value = on ? withTiming(1, { duration: ms, easing: Easing.linear }) : 1; }, [on, ms, t]);
  const cover = useAnimatedStyle(() => ({ transform: [{ translateY: t.value * (high + 24) }] }));
  return (
    <View onLayout={(event) => setHigh(event.nativeEvent.layout.height)} style={{ overflow: "hidden" }}>
      {children}
      {on && <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.cream }, cover]} />}
    </View>
  );
}

function Gem({ late }: { late: number }) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withDelay(late, withRepeat(withSequence(withTiming(1, { duration: 330 }), withTiming(0, { duration: 330 }), withDelay(440, withTiming(0, { duration: 0 }))), -1)); }, [late, t]);
  return <Animated.View style={[{ width: 14, height: 14, borderRadius: 3, backgroundColor: C.gem, borderBottomWidth: 3, borderColor: C.gemLip }, useAnimatedStyle(() => ({ transform: [{ translateY: -8 * t.value }, { rotate: "45deg" }] }))]} />;
}
const Thinking = ({ words }: { words: string | null }) => (
  <View accessible accessibilityLabel={words ?? "Looking in your pages."} accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 11, minHeight: 44, paddingLeft: 4 }}>
    {[0, 140, 280].map((late) => <Gem key={late} late={late} />)}
    {words && <Animated.View entering={FadeIn} style={{ flex: 1, marginLeft: 6 }}><Body firm>{words}</Body></Animated.View>}
  </View>
);

/** Where they type. A line of math gets the symbols a phone's keyboard hides. */
function Ask({ value, onChange, onSend, off, math, keys, hint, name }: { value: string; onChange: (text: string) => void; onSend: () => void; off: boolean; math: { variable: string | null } | null; /** There is room for the symbols. */ keys: boolean; hint: string; name: string }) {
  const { grow } = useScreen(), field = useRef<TextInput>(null), place = useRef({ start: 0, end: 0 }), [held, setHeld] = useState<{ start: number; end: number } | undefined>(), ready = !off && Boolean(value.trim());
  function press(key: MathKey) {
    const { start, end } = place.current, next = pressKey(key, value, Math.min(start, value.length), Math.min(end, value.length));
    play("tap"); onChange(next.value);
    place.current = { start: next.at, end: next.at };
    setHeld(place.current); field.current?.focus();
  }
  return (
    <View style={{ gap: 9 }}>
      {math && keys && (
        <View accessibilityLabel="Math keys" style={{ flexDirection: "row", flexWrap: "wrap", gap: 7, rowGap: 10 }}>
          {[...mathKeys(math.variable), NEW_LINE].map((key) => (
            <Pressable key={key.name} accessibilityRole="button" accessibilityLabel={key.name} disabled={off} onPress={() => press(key)} style={({ pressed }) => ({ flexGrow: 1, flexBasis: "22%", height: 46 * grow, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: C.cream, borderBottomWidth: pressed ? 1 : 4, borderColor: C.stoneLip })}>
              <Text style={{ fontFamily: F.name, fontSize: 21 * grow, fontStyle: key.insert === math.variable ? "italic" : "normal", color: C.ink }}>{key.label || "↵"}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
        <TextInput ref={field} accessibilityLabel={name} value={value} onChangeText={onChange} editable={!off} selection={held} onSelectionChange={(event) => { place.current = event.nativeEvent.selection; if (held) setHeld(undefined); }}
          placeholder={hint} placeholderTextColor={C.soft} maxLength={600} multiline={Boolean(math)} submitBehavior="submit" returnKeyType="send" onSubmitEditing={() => { if (ready) onSend(); }} autoCapitalize={math ? "none" : "sentences"} autoCorrect={!math} spellCheck={!math}
          style={{ flex: 1, minWidth: 0, minHeight: 60 * grow, maxHeight: 150 * grow, paddingHorizontal: 18, paddingTop: math ? 16 * grow : 0, paddingBottom: math ? 14 * grow : 0, borderRadius: 18, borderWidth: 3, borderColor: value ? C.gem : C.plum, backgroundColor: C.cream, fontFamily: F.name, fontSize: 19 * grow, color: C.ink }} />
        <Key label="Send" size="plain" disabled={!ready} sound="tap" onPress={onSend} />
      </View>
    </View>
  );
}
