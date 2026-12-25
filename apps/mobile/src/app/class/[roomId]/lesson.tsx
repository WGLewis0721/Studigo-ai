import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInUp } from "react-native-reanimated";
import { guideLine, lessonPage, pageText, type PageBlock, type QuestionBeat } from "@/lib/lesson-run";
import { nextPrize, type Proof } from "@/lib/results";
import type { Topic } from "@/lib/rooms";
import { useLesson } from "@/lib/use-lesson";
import { useClass } from "~/lib/facts";
import { Studigo } from "~/studigo/studigo";
import { Body, HowFar, Key, Plate, Round, Says, Sky, SoundKey, Tablet, Title } from "~/ui/kit";
import { Listen } from "~/ui/listen";
import { MathLessonPlay } from "~/ui/math-lesson";
import { Choice } from "~/ui/question";
import { Results } from "~/ui/results";
import { RichText } from "~/ui/rich-text";
import { C, F, useScreen } from "~/ui/theme";
import { Waiting } from "~/ui/waiting";

/** A lesson in the round's own clothes: the student's page first, then one question at a time. It is never graded. */
export default function LessonScreen() {
  const { roomId, topic: wanted } = useLocalSearchParams<{ roomId: string; topic?: string }>(), { data, failed, reload } = useClass(roomId), topic = data?.topics.find((item) => item.id === wanted) ?? data?.topics[0];
  return topic ? <Lesson key={topic.id} roomId={roomId} topic={topic} proof={data!.proof} /> : <Waiting failed={failed} onRetry={() => void reload()} />;
}

function PageText({ blocks, size = 18 }: { blocks: PageBlock[]; size?: number }) {
  return (
    <View style={{ gap: 11 }}>
      {blocks.map(({ kind, label, text }, i) => kind === "heading" ? <Title key={i} size={size * 1.2}>{text}</Title> : (
        <View key={i} style={{ flexDirection: "row", gap: 9 }}>
          {kind === "fact" && <View style={{ width: 9, height: 9, marginTop: size * 0.55, borderRadius: 5, backgroundColor: C.gem }} />}
          <Body size={size} style={{ flexShrink: 1 }}>{label && <Text style={{ fontFamily: F.firm }}>{label}: </Text>}{text}</Body>
        </View>
      ))}
    </View>
  );
}

function Lesson({ roomId, topic, proof }: { roomId: string; topic: Topic; proof: Proof | null }) {
  const lesson = useLesson(roomId, topic), { phase, step, source } = lesson, router = useRouter(), { safe, wide, roomy, short, grow } = useScreen();
  const [slow, setSlow] = useState(false), [showPage, setShowPage] = useState(false), scroll = useRef<ScrollView>(null);
  const beat = step && step.beat.kind !== "read" ? step.beat as QuestionBeat : null, answered = phase === "answered", asking = phase === "asking" || answered, tall = short ? 110 : roomy ? 230 : 160, ask = (beat?.kind === "blank" || (beat && beat.prompt.length > 90) ? 20 : 24) * grow;
  const reading = useMemo(() => source ? lessonPage(source.excerpt, topic.title) : null, [source, topic.title]), page = source?.pageNumber ? `page ${source.pageNumber}` : "your page";
  const next = useMemo(() => proof && nextPrize(proof, [topic.id]), [proof, topic.id]), has = proof?.topics.find((item) => item.id === topic.id)?.has ?? false;

  useEffect(() => { if (phase !== "opening") return; setSlow(false); const timer = setTimeout(() => setSlow(true), 8_000); return () => clearTimeout(timer); }, [phase]);
  useEffect(() => { if (lesson.told) scroll.current?.scrollTo({ y: 0, animated: true }); }, [lesson.told]);
  useEffect(() => setShowPage(false), [phase, lesson.now]);

  const map = () => router.dismissTo({ pathname: "/class/[roomId]", params: { roomId } });
  const quiz = () => router.replace({ pathname: "/class/[roomId]/quiz", params: { roomId, topic: topic.id } });

  if (phase === "done") return (
    <View style={{ flex: 1 }}><Sky dim={0.7} />
      <Results title={topic.title} right={0} total={0} together won={next ? [{ kind: "next", ...next }] : []} line={has ? "Old friends, you and this one." : "Now win it without me. That's how you get the gem."}>
        <Key size="big" slant label={has ? "Try it myself" : "Win the gem"} onPress={quiz} style={{ minWidth: 280 }} />
        <Key size="small" tone="stone" label="Show me again" disabled={lesson.busy} onPress={lesson.again} />
      </Results>
    </View>
  );

  const why = answered && beat && (
    <Animated.View entering={FadeInUp.duration(220)}>
      <Tablet style={{ gap: 11 }}>
        <Title color={lesson.hit ? C.gemLip : C.emberLip}>{lesson.hit ? "Got it." : lesson.shown ? "Here it is." : "Not yet."}</Title>
        <Body>{lesson.hit ? `Straight from ${page}.` : beat.kind === "blank" ? `${page[0]!.toUpperCase()}${page.slice(1)} says: ${guideLine(beat)}` : `The right answer is straight from ${page}.`}</Body>
        {showPage && reading && <View style={{ padding: 14, borderRadius: 16, backgroundColor: C.cream2 }}><PageText blocks={reading} size={17} /></View>}
        <Key size="big" slant wide tone={lesson.hit ? "gem" : "gold"} label="Next" disabled={lesson.busy} onPress={lesson.next} style={{ marginTop: 4 }} />
        {reading && (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showPage }} onPress={() => setShowPage(!showPage)} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: F.firm, fontSize: 16, color: C.gemLip }}>{showPage ? "Hide the page" : "Show me the page"}</Text>
          </Pressable>
        )}
      </Tablet>
    </Animated.View>
  );

  // its place is kept, so nothing jumps when an answer is picked
  const check = !answered && <View style={{ minHeight: 96, paddingHorizontal: 14, paddingBottom: roomy ? 0 : safe.bottom + 8, alignItems: "center" }}>{lesson.picked.length > 0 && <Key size="big" slant label="Check it" onPress={lesson.check} style={{ minWidth: 280 }} />}</View>;

  return (
    <View style={{ flex: 1 }}>
      <Sky dim={0.5} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 14, paddingTop: safe.top + 10, paddingBottom: 6 }}>
        <Round icon="back" label="Back to the map" sound="next" onPress={map} />
        {asking ? <HowFar now={lesson.now} total={lesson.total} /> : phase === "reading" || phase === "math" || phase === "thin" ? <Plate size={17} style={{ flexShrink: 1 }}>{topic.title}</Plate> : null}
        <SoundKey />
      </View>

      {(phase === "opening" || phase === "failed") && (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 20, padding: 20 }}>
          <Studigo pose="read" width={260} height={210} thinking={phase === "opening"} />
          <Says tail="up">{lesson.failure?.line ?? (slow ? "Still looking. You have a lot of pages. Impressive." : "Finding the right page. One second.")}</Says>
          {lesson.failure && (lesson.failure.fix === "bag" ? <Key size="big" slant tone="gem" label="Add a page" onPress={() => router.replace({ pathname: "/class/[roomId]/bag", params: { roomId } })} /> : <Key size="big" slant tone="gem" label="Try again" disabled={lesson.busy} onPress={lesson.retry} />)}
        </View>
      )}

      {(phase === "reading" || phase === "thin") && reading && (
        <View style={{ flex: 1, flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "stretch", gap: wide ? 28 : 0, width: "100%", maxWidth: wide ? 1080 : 620 * grow, alignSelf: "center", paddingHorizontal: 14, paddingBottom: safe.bottom + 10 }}>
          <View style={{ flex: wide ? 0.7 : undefined, flexDirection: wide ? "column-reverse" : "row", alignItems: "center", gap: 8, marginBottom: wide ? 0 : -14 }}>
            <Studigo pose="read" width={tall * 1.1} height={tall} framing={wide ? "stage" : "behind"} working />
            <Says tail="none" most={360} style={{ flexShrink: 1, marginBottom: wide ? 0 : 20 }}>{lesson.math ? "Here's your page. Look it over, then I'll show you how one works." : phase === "thin" ? "Your page only says a little about this one. Read it with me." : "Read this with me. Then I get to ask you stuff."}</Says>
          </View>
          <View style={{ flex: 1, justifyContent: "center", gap: 14, maxHeight: wide ? "92%" : undefined }}>
            <Tablet style={{ flexShrink: 1, padding: 0, overflow: "hidden" }}>
              <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, gap: 12 }}>
                <Text accessibilityRole="header" style={{ fontFamily: F.firm, fontSize: 16, color: C.soft }}>From {page}</Text>
                {lesson.told && (
                  <View accessibilityLiveRegion="polite" style={{ gap: 8, padding: 15, borderRadius: 18, backgroundColor: "#d5f6ef" }}>
                    <Title size={20}>{lesson.told.state === "failed" ? "Hm." : "Here's how I'd say it"}</Title>
                    {lesson.told.state === "ready" ? <RichText text={lesson.told.text} /> : <Body>{lesson.told.state === "loading" ? "Thinking of a good way to put it…" : "I can't find the words right now. Your page still can."}</Body>}
                  </View>
                )}
                <PageText blocks={reading} />
              </ScrollView>
            </Tablet>
            <Key size="big" slant label={lesson.math ? "Show me one" : phase === "thin" ? "Got it" : "Ask me"} disabled={lesson.busy} onPress={lesson.next} style={{ minWidth: 280 }} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
              <Listen text={pageText(reading)} />
              {!lesson.told && <Key tone="stone" size="small" label="Say it simpler" onPress={lesson.tellMe} />}
            </View>
          </View>
        </View>
      )}

      {phase === "math" && lesson.math && <MathLessonPlay math={lesson.math} busy={lesson.busy} onDone={lesson.mathDone} />}

      {asking && beat && (
        <>
          <ScrollView key={lesson.now} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 14, paddingBottom: answered ? safe.bottom + 14 : 10 }}>
            <View style={{ width: "100%", maxWidth: wide ? 1080 : 620 * grow, flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "stretch", gap: wide ? 28 : 0 }}>
              <View style={{ flex: wide ? 1 : undefined }}>
                <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: answered ? "center" : "space-between", height: tall, marginBottom: -20, marginHorizontal: 6 }}>
                  <Studigo pose={answered ? lesson.hit ? "celebrate" : "read" : "center"} width={tall * 1.16} height={tall} framing="behind" working={!answered} company={answered ? null : `${lesson.now}:${lesson.picked.join()}`}
                    news={answered ? lesson.shown ? null : lesson.hit ? "correct" : "wrong" : lesson.crossed !== null ? "hintOpened" : null} />
                  {!answered && <Key tone="stone" size="small" sound="pick" label={lesson.crossed === null && beat.options.length > 2 ? "Hint" : "Show me"} onPress={lesson.hint} style={{ marginBottom: 39 }} />}
                </View>
                {!(answered && !wide) && (
                  <Tablet>
                    <Text accessibilityRole="header" style={{ fontFamily: F.big, fontSize: ask, lineHeight: ask * 1.28, letterSpacing: -0.3, color: C.ink }}>
                      {beat.kind === "blank" ? <>{beat.before}<Text style={{ color: lesson.picked.length ? C.gemLip : C.soft, textDecorationLine: "underline" }}>{lesson.picked.length ? beat.options[lesson.picked[0]!] : " ? "}</Text>{beat.after}</> : beat.prompt}
                    </Text>
                  </Tablet>
                )}
                {!wide && why}
              </View>
              <View style={{ flex: wide ? 1 : undefined, paddingTop: wide ? 0 : 16, gap: 14 }}>
                <View accessibilityRole="radiogroup" accessibilityLabel={beat.kind === "blank" ? "Which word is missing?" : "Answer choices"} style={{ gap: 13 }}>
                  {beat.options.map((text, i) => {
                    const right = answered && guideLine(beat).includes(text) && (beat.kind !== "blank" || text === beat.answer), picked = lesson.picked.includes(i);
                    if (answered && !right && !picked) return null;
                    return <Choice key={i} badge={String.fromCharCode(65 + i)} name={text} look={right ? "right" : answered ? "wrong" : picked ? "picked" : null} crossed={!answered && lesson.crossed === i} disabled={answered} onPress={() => lesson.pick(i)} />;
                  })}
                </View>
                {roomy && check}
                {wide && why}
              </View>
            </View>
          </ScrollView>
          {!roomy && check}
        </>
      )}
    </View>
  );
}
