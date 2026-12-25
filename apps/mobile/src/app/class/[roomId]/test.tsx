import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { spokenQuestion } from "@/lib/practice-assessment";
import { countWord, usesChoices, type QuizRun } from "@/lib/quiz-run";
import { gateLine, misses, rightOf, testLines, toLearn, type TestAnswer } from "@/lib/test-run";
import { useTestRun } from "@/lib/use-test-run";
import { useWon } from "@/lib/use-won";
import { useClass, type ClassFacts } from "~/lib/facts";
import { Studigo } from "~/studigo/studigo";
import { HowFar, Key, Round, Says, Sky, SoundKey, Tablet, Title } from "~/ui/kit";
import { Listen } from "~/ui/listen";
import { Prompt } from "~/ui/math";
import { Answer, Why } from "~/ui/question";
import { Results } from "~/ui/results";
import { C, F, useScreen } from "~/ui/theme";
import { useTyping } from "~/ui/typing";
import { Waiting } from "~/ui/waiting";

const EMPTY: TestAnswer = { selectedChoice: null, response: "" }, NO_ANSWERS: QuizRun["answers"] = [];
const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);

/** What it wins is told apart from what was there before, so it starts from what the server knows right now. */
export default function TestScreen() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>(), { data, fresh, failed, reload } = useClass(roomId);
  return data && fresh ? <Test roomId={roomId} facts={data} reload={() => void reload()} /> : <Waiting failed={failed} onRetry={() => void reload()} />;
}

/** Through the gate: a whole test with him keeping quiet, then what it won, then a look at what got away. */
function Test({ roomId, facts: { title, topics, proof }, reload }: { roomId: string; facts: ClassFacts; reload: () => void }) {
  const [topicIds] = useState(() => topics.map((topic) => topic.id)), run = useTestRun({ roomId, topicIds }), { phase, index } = run, marked = phase === "finished", [shown, setShown] = useState(false);
  // the saved answers are asked for again the moment it is marked, and the results wait for them
  useEffect(() => setShown(marked), [marked]);
  const won = useWon({ phase: marked ? shown ? "finished" : "result" : phase === "building" ? "building" : "answering", answers: NO_ANSWERS, index: 0, total: 1 }, proof, topicIds, reload);
  const router = useRouter(), { safe, wide, roomy, short, grow } = useScreen(), typing = useTyping(), small = typing && !roomy, tall = short ? 104 : roomy ? 230 : 160;

  const question = phase === "answering" ? run.questions[index] ?? null : null, given = question ? run.answers[question.id] ?? EMPTY : EMPTY, done = question ? !run.open.includes(index) : false;
  const away = run.result ? misses(run.result) : [], look = phase === "review" ? away[run.at] ?? null : null, learn = run.result ? toLearn(run.result) : null;
  const total = run.questions.length, left = run.open.length, toGet = run.gate.kind === "again" && away.length > 0, begun = run.gate.kind === "going" && run.gate.done > 0;
  const map = () => router.dismissTo({ pathname: "/class/[roomId]", params: { roomId } });
  useEffect(() => { if (phase !== "answering") Keyboard.dismiss(); }, [phase]);

  if (marked && run.result) { const right = rightOf(run.result); return (
    <View style={{ flex: 1 }}><Sky dim={0.7} />
      <Results title={title} right={right} total={run.result.reviews.length} won={won} line={testLines(run.result)}>
        {away.length ? <Key size="big" slant label="See what got away" onPress={run.review} style={{ maxWidth: "92%" }} /> : <Key size="big" slant label="Keep going" onPress={map} style={{ minWidth: 280 }} />}
      </Results>
    </View>
  ); }

  // its place is kept, so nothing jumps when an answer is given
  const keys = question && (
    <View style={{ width: "100%", maxWidth: 520, alignSelf: "center", gap: 8, paddingTop: 4, paddingHorizontal: roomy ? 0 : 14, paddingBottom: typing || roomy ? 8 : safe.bottom + 8 }}>
      {run.unsaved && <Pressable accessibilityRole="button" onPress={() => run.answer(given)} style={{ minHeight: 44, justifyContent: "center" }}><Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16, color: C.cream, textAlign: "center" }}>That one isn't saved yet. <Text style={{ textDecorationLine: "underline" }}>Save it</Text></Text></Pressable>}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ width: 48 * grow }}>{index > 0 && <Round icon="back" label="Back one question" onPress={() => run.goTo(index - 1)} />}</View>
        <Key size="big" slant={done} tone={done ? "ember" : "stone"} sound="next" label={done ? "Next" : "Skip for now"} onPress={run.next} style={{ flex: 1, minHeight: 66 * grow }} />
      </View>
    </View>
  );
  const center = "center" as const;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Sky dim={0.5} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: safe.top + 10, paddingBottom: 6 }}>
        <Round icon="close" label="Leave. Your answers are kept." onPress={map} />
        {question ? <HowFar now={index} total={total} /> : look ? <HowFar now={run.at} total={away.length} /> : null}
        <SoundKey />
      </View>

      {!question && !look && (
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: center, justifyContent: center, gap: 18, padding: 18, paddingBottom: safe.bottom + 24 }}>
          {phase === "gate" && <View style={{ alignItems: center, gap: 2 }}><Title size={34} color={C.cream} style={{ textAlign: center }}>Test day</Title><Text style={{ fontFamily: F.firm, fontSize: 18 * grow, color: C.cream, textAlign: center }}>{title}</Text></View>}
          {phase === "check" && <Says>{left ? `${capital(countWord(left))} still open. Want another go at ${left === 1 ? "it" : "them"}?` : `That's all ${countWord(total)}. Ready to hand it in?`}</Says>}
          <Studigo pose={phase === "gate" ? "wave" : phase === "check" ? left ? "center" : "celebrate" : phase === "opening" ? "center" : "read"} width={tall * 1.7} height={tall * 1.35} thinking={phase === "building" || phase === "marking"} news={phase === "check" && !left ? "cardGood" : null} />
          {phase === "gate" && <>
            <Says tail="up">{gateLine(run.gate)}</Says>
            {toGet ? <Key size="big" slant sound="pick" label="See what got away" onPress={run.review} /> : <Key size="big" slant sound="pick" label={begun ? "Keep going" : run.gate.kind === "again" ? "New test" : "Start"} onPress={run.start} style={{ minWidth: 240 }} />}
            {(toGet || begun) && <Key size="small" tone="stone" label="Start a new one" onPress={run.fresh} />}
          </>}
          {(phase === "building" || phase === "marking") && <Says tail="up">{phase === "building" ? "Writing your test from your own pages. It takes a moment." : "Reading every answer. Hang on!"}</Says>}
          {phase === "failed" && <><Says tail="up">{run.error}</Says><Key size="big" slant tone="gem" label="Try again" onPress={run.retry} /></>}
          {phase === "check" && <>
            {left ? <Key size="big" slant tone="gem" label="Go back" onPress={run.sweep} style={{ minWidth: 240 }} /> : <Key size="big" slant label="Hand it in" onPress={run.handIn} style={{ minWidth: 240 }} />}
            <Key size="small" tone="stone" label={left ? "Hand it in like this" : "Look it over first"} onPress={left ? run.handIn : () => run.goTo(0)} />
          </>}
        </ScrollView>
      )}

      {(question || look) && (
        <ScrollView key={question?.id ?? look!.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: center, alignItems: center, paddingHorizontal: 14, paddingBottom: look ? safe.bottom + 14 : 10 }}>
          <View style={{ width: "100%", maxWidth: wide ? 1080 : 620 * grow, flexDirection: wide ? "row" : "column", alignItems: wide ? center : "stretch", gap: wide ? 28 : 0 }}>
            <View style={{ flex: wide ? 1 : undefined }}>
              {!small && (
                <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: look ? center : "space-between", height: look ? tall * 0.8 : tall, marginBottom: -20, marginHorizontal: 6 }}>
                  <Studigo pose={look ? "read" : "center"} width={(look ? tall * 0.8 : tall) * 1.16} height={look ? tall * 0.8 : tall} framing="behind" working company={question ? `${question.id}:${given.selectedChoice}:${given.response.length}` : null} />
                  {question && <View style={{ marginBottom: 34 }}><Listen key={question.id} text={spokenQuestion(question)} /></View>}
                </View>
              )}
              <Tablet><Prompt prompt={(question ?? look)!.prompt} typed={question ? given.response.trim() : look!.expected_answer ?? ""} size={((question ?? look)!.prompt.length > 90 ? 20 : 24) * grow} /></Tablet>
            </View>
            <View style={{ flex: wide ? 1 : undefined, paddingTop: wide ? 0 : 16, gap: 14 }}>
              {question && <Answer question={question} choice={given.selectedChoice} written={given.response} locked={false} onChoice={(selectedChoice) => run.answer({ selectedChoice, response: "" })} onWritten={(response) => run.answer({ selectedChoice: null, response })} onDone={() => { Keyboard.dismiss(); if (done) run.next(); }} />}
              {roomy && keys}
              {look && <>
                <Answer question={look} choice={look.selected_choice} written="" locked correct={look.correct_choice} onChoice={() => {}} onWritten={() => {}} onDone={() => {}} />
                <Why key={look.id} question={look} heading="Here it is." said={look.response ?? ""} line={(usesChoices(look.kind) ? look.selected_choice !== null : look.response) ? undefined : "You left this one open."}
                  result={{ isCorrect: false, expectedAnswer: look.expected_answer, explanation: look.explanation, feedback: look.feedback, citations: look.citations ?? [] }}
                  next={run.at + 1 < away.length ? <Key size="big" slant wide tone="gold" label="Next" onPress={run.nextLook} />
                    : learn ? <Key size="big" slant wide label="Show me how" note={learn.title} onPress={() => router.replace({ pathname: "/class/[roomId]/lesson", params: { roomId, topic: learn.topic_id } })} />
                    : <Key size="big" slant wide label="Keep going" onPress={map} />} />
              </>}
            </View>
          </View>
        </ScrollView>
      )}
      {!roomy && keys}
    </KeyboardAvoidingView>
  );
}
