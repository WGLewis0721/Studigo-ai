import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { choiceIsCorrect, packAnswer, packCount, type PackQuestion, type PackTopic } from "@/lib/study-pack";
import type { RunQuestion } from "@/lib/quiz-run";
import { dropPack, usePacks, type StoredPack } from "~/lib/packs";
import { play, useHim } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { Body, HowFar, Key, Plate, Round, Says, Sky, SoundKey, Tablet, Title } from "~/ui/kit";
import { MathText, Prompt, isMath } from "~/ui/math";
import { Choice, Why } from "~/ui/question";
import { C, F, useScreen } from "~/ui/theme";

/** The study pack kept on this phone, for a car or a waiting room. Nothing here asks for the internet, and nothing here counts. */
export default function PackScreen() {
  const { room } = useLocalSearchParams<{ room?: string }>(), { packs, reload } = usePacks(), router = useRouter();
  const [roomId, setRoomId] = useState(room), [topicId, setTopicId] = useState<string | null>(null), [quizzing, setQuizzing] = useState(false);
  if (!packs) return <View style={{ flex: 1 }}><Sky /></View>;
  const stored = packs.find((pack) => pack.roomId === roomId) ?? (packs.length === 1 ? packs[0] : undefined), topic = stored?.pack.topics.find(({ id }) => id === topicId);
  const out = () => router.canGoBack() ? router.back() : router.replace("/");

  if (!stored) return (
    <Page title="Study packs" onBack={out} says={packs.length ? "Which one are we taking?" : "Nothing packed yet. A grown-up can pack a class for us."}>
      {packs.map((pack) => <Key key={pack.id} wide tone="stone" label={pack.classTitle} onPress={() => setRoomId(pack.roomId)} />)}
    </Page>
  );
  if (!topic) return <Topics stored={stored} onBack={() => packs.length > 1 && !room ? setRoomId(undefined) : out()} onOpen={setTopicId} onDrop={() => void dropPack(stored.id).then(reload)} />;
  if (quizzing) return <Quiz topic={topic} onDone={() => setQuizzing(false)} />;
  return (
    <Page title={topic.title} onBack={() => setTopicId(null)} says="Straight from your pages." foot={topic.questions.length ? <Key size="big" slant label="Check yourself" onPress={() => setQuizzing(true)} /> : undefined}>
      <Tablet style={{ gap: 14 }}>
        {topic.facts.map((fact, i) => <View key={i}>{isMath(fact.text) ? <MathText source={fact.text} size={19} /> : <Body>{fact.text}</Body>}{fact.page !== null && <Body size={15} color={C.soft}>Page {fact.page}</Body>}</View>)}
        {topic.terms.map((term) => <View key={term.term}><Body firm>{term.term}</Body><Body>{term.definition}</Body></View>)}
        {!topic.facts.length && !topic.terms.length && <Body>Only questions for this one.</Body>}
      </Tablet>
    </Page>
  );
}

function Page({ title, onBack, says, foot, children }: { title: string; onBack: () => void; says: string; foot?: React.ReactNode; children: React.ReactNode }) {
  const { safe, wide, roomy, short, grow } = useScreen(), words = useHim((him) => him.words), tall = short ? 100 : roomy ? 200 : 130;
  return (
    <View style={{ flex: 1 }}>
      <Sky dim={0.5} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 14, paddingTop: safe.top + 10, paddingBottom: 6 }}><Round icon="back" label="Back" sound="next" onPress={onBack} /><Plate size={17} style={{ flexShrink: 1 }}>{title}</Plate><SoundKey /></View>
      <View style={{ flex: 1, flexDirection: wide ? "row" : "column", alignItems: "center", justifyContent: "center", gap: wide ? 24 : 8, paddingHorizontal: 14 }}>
        <View style={{ flex: wide ? 0.7 : undefined, flexDirection: wide ? "column-reverse" : "row", alignItems: "center", gap: 8 }}><Studigo pose="read" width={tall * 1.2} height={tall} /><Says tail="none" most={220} style={{ flexShrink: 1 }}>{words ?? says}</Says></View>
        <View style={{ flex: 1, width: "100%", maxWidth: 560 * grow, paddingBottom: safe.bottom + 10, gap: 14 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: wide ? "center" : "flex-start", gap: 14, paddingVertical: 8 }}>{children}</ScrollView>
          {foot}
        </View>
      </View>
    </View>
  );
}

function Topics({ stored: { pack, savedAt }, onBack, onOpen, onDrop }: { stored: StoredPack; onBack: () => void; onOpen: (id: string) => void; onDrop: () => void }) {
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`, next = pack.sessions.find((session) => session.date >= today);
  const first = new Set(next?.steps.map((step) => step.topicId)), topics = [...pack.topics].sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)));
  return (
    <Page title={pack.classTitle} onBack={onBack} says="No internet? No problem. I packed your pages.">
      {topics.map((topic) => topic.status === "ready"
        ? <Key key={topic.id} wide tone={first.has(topic.id) ? "gem" : "stone"} label={topic.title} note={first.has(topic.id) ? `Next in the plan. ${packCount(topic)}` : packCount(topic)} onPress={() => onOpen(topic.id)} />
        : <Key key={topic.id} wide disabled label={topic.title} note="Not ready yet" onPress={() => {}} />)}
      <Body size={15} color={C.cream} style={{ textAlign: "center" }}>Practice here is just for you. Gems wait for the real thing. Packed {new Date(savedAt).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.</Body>
      <Pressable accessibilityRole="button" onPress={() => { play("next"); onDrop(); }} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}><Text style={{ fontFamily: F.firm, fontSize: 16, color: C.cream, textDecorationLine: "underline" }}>Unpack this one</Text></Pressable>
    </Page>
  );
}

/** One at a time, like a round. With no one to mark it, a written answer is held up against the right one. */
function Quiz({ topic: { questions, title }, onDone }: { topic: PackTopic; onDone: () => void }) {
  const { safe, wide, roomy, short, grow } = useScreen(), [at, setAt] = useState(0), [picked, setPicked] = useState<number | null>(null), [shown, setShown] = useState(false), question: PackQuestion | undefined = questions[at], tall = short ? 104 : roomy ? 230 : 150;
  if (!question) return <Page title={title} onBack={onDone} says="That's all of them. Want to read it once more?" foot={<Key size="big" slant label="Back to the page" onPress={onDone} />}>{null}</Page>;
  const choosing = question.correctIndex !== null, right = picked !== null && choiceIsCorrect(question, picked);
  const show = (index: number | null) => { setPicked(index); setShown(true); play(!choosing ? "pop" : index !== null && choiceIsCorrect(question, index) ? "right" : "notYet"); };
  const next = () => { setAt(at + 1); setPicked(null); setShown(false); };
  return (
    <View style={{ flex: 1 }}>
      <Sky dim={0.5} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: safe.top + 10 }}><Round icon="close" label="Back to the page" onPress={onDone} /><HowFar now={at} total={questions.length} /><SoundKey /></View>
      <ScrollView key={question.id} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 14, paddingBottom: safe.bottom + 16 }}>
        <View style={{ width: "100%", maxWidth: wide ? 1080 : 620 * grow, flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "stretch", gap: wide ? 28 : 16 }}>
          <View style={{ flex: wide ? 1 : undefined }}>
            <View style={{ height: tall, marginBottom: -20, marginLeft: 6 }}><Studigo width={tall * 1.16} height={tall} framing="behind" working={!shown} news={shown && choosing ? right ? "correct" : "wrong" : null} /></View>
            <Tablet><Prompt prompt={question.prompt} typed="" size={(question.prompt.length > 90 ? 20 : 24) * grow} /></Tablet>
          </View>
          <View style={{ flex: wide ? 1 : undefined, gap: 13 }}>
            {choosing && question.choices.map((text, i) => shown && i !== picked && i !== question.correctIndex ? null : <Choice key={i} button badge={String.fromCharCode(65 + i)} name={text} look={shown ? i === question.correctIndex ? "right" : "wrong" : null} disabled={shown} onPress={() => show(i)} />)}
            {!choosing && !shown && <><Body firm color={C.cream} style={{ textAlign: "center" }}>Say it out loud, or write it down.</Body><Key size="big" slant label="Show the answer" onPress={() => show(null)} /></>}
            {shown && <Why question={{ ...question, difficulty: "", topic_id: null } as RunQuestion} said="" heading={choosing ? undefined : "Here it is."} line={choosing ? undefined : `${packAnswer(question)}`}
              result={{ isCorrect: choosing ? right : true, expectedAnswer: null, explanation: question.explanation ?? (choosing ? "" : "Check yours against this one."), feedback: "", citations: question.pages.map((pageNumber) => ({ documentId: "", documentName: "Your files", pageNumber })) as never }}
              next={<Key size="big" slant wide tone={right ? "gem" : "gold"} label={at + 1 < questions.length ? "Next" : "Done"} onPress={next} style={{ marginTop: 4 }} />} />}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
