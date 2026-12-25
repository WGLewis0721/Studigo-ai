import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { playTopicOr } from "~/lib/round";
import { quizTopics } from "@/lib/play-class";
import { spokenQuestion } from "@/lib/practice-assessment";
import { endLines, isAnswered, summarize } from "@/lib/quiz-run";
import { useQuizRun } from "@/lib/use-quiz-run";
import { useWon } from "@/lib/use-won";
import { useClass, type ClassFacts } from "~/lib/facts";
import { play } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { Body, Key, Round, Says, Sky, SoundKey, Tablet, Title } from "~/ui/kit";
import { Listen } from "~/ui/listen";
import { Prompt } from "~/ui/math";
import { Answer, Why } from "~/ui/question";
import { Results } from "~/ui/results";
import { Sheet } from "~/ui/sheet";
import { C, F, useScreen } from "~/ui/theme";
import { Waiting } from "~/ui/waiting";

const SILENT = { event() {} };

/** A round needs what the server knows right now, so what it wins can be told apart from what was there before. */
export default function Quiz() {
  const { roomId, topic } = useLocalSearchParams<{ roomId: string; topic?: string }>(), { data, fresh, failed, reload } = useClass(roomId);
  return data && fresh ? <Rounds key={topic} roomId={roomId} asked={topic} facts={data} reload={() => void reload()} /> : <Waiting failed={failed} line="Getting my questions ready." onRetry={() => void reload()} />;
}

function Rounds({ roomId, asked, facts, reload }: { roomId: string; asked?: string; facts: ClassFacts; reload: () => void }) {
  const [topicIds] = useState(() => quizTopics(facts.topics, asked)), router = useRouter(), { safe, wide, roomy, short } = useScreen();
  const run = useQuizRun({ roomId, topicIds, companion: SILENT }), won = useWon(run, facts.proof, topicIds, reload);
  const { phase, question, result } = run, title = playTopicOr(facts, topicIds), right = result?.isCorrect ?? false, answering = phase === "answering", ready = Boolean(question && isAnswered(question, run.choice, run.written));
  const [leaving, setLeaving] = useState(false), [slow, setSlow] = useState(false), typing = useTyping(), summary = useMemo(() => summarize(run.answers), [run.answers]);

  useEffect(() => { if (phase !== "building") return; setSlow(false); const timer = setTimeout(() => setSlow(true), 10_000); return () => clearTimeout(timer); }, [phase]);
  useEffect(() => { if (phase === "result") { Keyboard.dismiss(); play(right ? "right" : "notYet"); } }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each phase
  const map = () => router.dismissTo({ pathname: "/class/[roomId]", params: { roomId } });
  const leave = () => run.answers.length && phase !== "finished" ? setLeaving(true) : map();
  useEffect(() => { const back = BackHandler.addEventListener("hardwareBackPress", () => { leave(); return true; }); return () => back.remove(); });

  if (phase === "finished") return <View style={{ flex: 1 }}><Sky dim={0.7} /><Results title={title} right={summary.right} total={summary.total} won={won} line={endLines(summary)[0]!} onDone={map} onAgain={run.again} /></View>;

  const tall = short ? 110 : roomy ? 230 : 172, small = typing && !roomy;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Sky dim={0.5} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: safe.top + 10, paddingBottom: 6 }}>
        <Round icon="close" label="Leave" onPress={leave} />
        {run.total > 0 && question ? <HowFar now={run.index} total={run.total} /> : null}
        <SoundKey />
      </View>

      {!question ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 20, padding: 20 }}>
          <Studigo pose={phase === "failed" ? "read" : "center"} width={260} height={210} thinking={phase === "building"} />
          <Says tail="up">{phase === "failed" ? run.error ?? "Studigo could not start this set." : slow ? "Still going. Every question comes from your own files." : "Writing your questions. Good ones take a moment."}</Says>
          {phase === "failed" && <Key size="big" slant tone="gem" label="Try again" onPress={run.retry} />}
        </View>
      ) : (
        <>
          <ScrollView key={question.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 14, paddingBottom: result ? safe.bottom + 14 : 10 }}>
            <View style={{ width: "100%", maxWidth: wide ? 1080 : 620, flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "stretch", gap: wide ? 28 : 0 }}>
              <View style={{ flex: wide ? 1 : undefined }}>
                {!small && (
                  <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: result ? "center" : "space-between", height: tall, marginBottom: -20, marginHorizontal: 6 }}>
                    <Studigo pose={result ? right ? "celebrate" : "read" : phase === "checking" ? "read" : "center"} width={tall * 1.16} height={tall} framing="behind" thinking={phase === "checking"} working={answering} company={answering ? `${question.id}:${run.choice}:${run.written.length}` : null}
                      news={!result ? null : right ? question.comeback ? "comeback" : "correct" : "wrong"} />
                    {!result && <View style={{ flexShrink: 1, alignItems: "flex-end", gap: 10, marginBottom: 34 }}>
                      {question.comeback && <Says tail="none" most={180}>This one got you last time.</Says>}
                      {answering && !(question.comeback && short) && <Listen key={question.id} text={spokenQuestion(question)} />}
                    </View>}
                  </View>
                )}
                {!(result && !wide) && <Tablet><Prompt prompt={question.prompt} typed={run.written.trim()} size={question.prompt.length > 90 ? 20 : 24} /></Tablet>}
                {result && !wide && <Why question={question} result={result} said={run.written.trim()} onNext={run.next} />}
              </View>
              <View style={{ flex: wide ? 1 : undefined, paddingTop: wide ? 0 : 16, gap: 14 }}>
                <Answer question={question} choice={run.choice} written={run.written} locked={!answering} correct={result ? result.correctChoice : undefined} onChoice={run.setChoice} onWritten={run.setWritten} onDone={() => { if (ready) run.send(3); else Keyboard.dismiss(); }} />
                {result && wide && <Why question={question} result={result} said={run.written.trim()} onNext={run.next} />}
              </View>
            </View>
          </ScrollView>
          {!result && (
            // its place is kept, so nothing jumps when an answer is picked
            <View style={{ minHeight: 84, paddingHorizontal: 14, paddingTop: 4, paddingBottom: typing ? 8 : safe.bottom + 8, alignItems: "center" }}>
              {ready && run.error && answering ? (
                <View style={{ width: "100%", maxWidth: 520, gap: 10 }}><Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16, lineHeight: 21, color: C.cream, textAlign: "center" }}>{run.error}</Text><Key wide slant tone="gem" label="Try again" onPress={run.retry} /></View>
              ) : ready && (
                <View style={{ width: "100%", maxWidth: 520, flexDirection: "row", gap: 16 }}>
                  <Key tone="stone" label="Just a guess" spoken="Just a guess. Sends your answer and says you were guessing." disabled={!answering} onPress={() => run.send(1)} style={{ flex: 1 }} />
                  <Key slant label="I'm sure" spoken="I'm sure. Sends your answer and says you are confident." disabled={!answering} onPress={() => run.send(3)} style={{ flex: 1 }} />
                </View>
              )}
            </View>
          )}
        </>
      )}

      <Sheet open={leaving} onClose={() => setLeaving(false)} label="Leave now?">
        <Title>Leave now?</Title><Body>Your answers so far are saved.</Body>
        <Key size="big" wide tone="gem" label="Stay" onPress={() => setLeaving(false)} />
        <Key size="small" tone="stone" label="Leave" onPress={() => { setLeaving(false); map(); }} />
      </Sheet>
    </KeyboardAvoidingView>
  );
}

const HowFar = ({ now, total }: { now: number; total: number }) => <Text accessibilityLabel={`Question ${now + 1} of ${total}`} style={{ fontFamily: F.big, fontSize: 20, color: C.cream }}>{now + 1} of {total}</Text>;

function useTyping() {
  const [on, setOn] = useState(false);
  useEffect(() => { const up = Keyboard.addListener("keyboardDidShow", () => setOn(true)), down = Keyboard.addListener("keyboardDidHide", () => setOn(false)); return () => { up.remove(); down.remove(); }; }, []);
  return on;
}
