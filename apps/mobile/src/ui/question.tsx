import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInUp } from "react-native-reanimated";
import { readMathAsk } from "@/lib/math-question";
import { oneLine, resultHeading, usesChoices, whySteps, SURE_WRONG_LINE, type RunQuestion, type RunResult } from "@/lib/quiz-run";
import { play } from "~/studigo/him";
import { Body, Key, Tablet, Title } from "./kit";
import { MathText, Steps, isMath } from "./math";
import { C, F } from "./theme";

const Told = ({ text }: { text: string }) => isMath(text) ? <MathText source={text} size={20} /> : <Text style={{ flexShrink: 1, fontFamily: F.firm, fontSize: 17, lineHeight: 23, color: C.ink }}>{text}</Text>;

/** Where a question is answered: choices to pick, or a place to type. `correct` is set once it has been marked. */
export function Answer({ question, choice, written, locked, correct, onChoice, onWritten, onDone }: {
  question: RunQuestion; choice: number | null; written: string; locked: boolean; correct?: number | null; onChoice: (index: number) => void; onWritten: (text: string) => void; onDone: () => void;
}) {
  const marked = correct !== undefined, math = Boolean(readMathAsk(question.prompt)), binary = question.kind === "true_false", long = question.kind === "short_answer";
  if (!usesChoices(question.kind)) return marked ? null : (
    <TextInput accessibilityLabel="Your answer" value={written} onChangeText={onWritten} editable={!locked} multiline={long} maxLength={long ? 1200 : 120} autoCapitalize={math ? "none" : "sentences"} autoCorrect={!math} spellCheck={!math}
      keyboardType={math ? "numbers-and-punctuation" : "default"} returnKeyType={long ? "default" : "done"} onSubmitEditing={long ? undefined : onDone} placeholder={math ? "Type a number, like 5 or 2/3" : long ? "Answer in a sentence or two" : "The missing word or phrase"} placeholderTextColor={C.soft}
      style={{ minHeight: long ? 104 : 64, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 18, borderWidth: 4, borderColor: written ? C.gem : C.stoneLip, backgroundColor: C.cream, fontFamily: F.name, fontSize: 21, color: C.ink, textAlignVertical: long ? "top" : "center" }} />
  );
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Answer choices" style={{ flexDirection: binary ? "row" : "column", gap: 13 }}>
      {question.choices.map((text, index) => {
        const right = marked && index === correct, wrong = marked && !right && index === choice, picked = !marked && choice === index;
        if (marked && !right && !wrong) return null;
        const [face, lip] = right ? [C.gem, C.gemLip] : wrong ? [C.gold, C.goldLip] : picked ? [C.cream, C.gemLip] : [C.stone, C.stoneLip];
        return (
          <Pressable key={index} accessibilityRole="radio" accessibilityState={{ checked: choice === index, disabled: locked }} accessibilityLabel={`${binary ? "" : `${String.fromCharCode(65 + index)}. `}${text}${right ? ". Right answer" : wrong ? ". Your pick" : ""}`} disabled={locked} onPress={() => { play("pick"); onChoice(index); }}
            style={{ flex: binary ? 1 : undefined, minHeight: binary && !marked ? 118 : 62, marginBottom: 7 }}>
            {({ pressed }) => (
              <>
                <View style={[StyleSheet.absoluteFill, { top: 7, bottom: -7, borderRadius: 18, backgroundColor: lip, boxShadow: "0px 12px 16px -8px rgba(24,8,54,0.55)" }]} />
                <View style={{ flex: 1, minHeight: 62, flexDirection: binary && !marked ? "column" : "row", alignItems: "center", justifyContent: binary && !marked ? "center" : "flex-start", gap: 12, padding: 9, paddingRight: 14, borderRadius: 18, overflow: "hidden", backgroundColor: face, borderWidth: picked ? 4 : 0, borderColor: C.gem, transform: [{ translateY: pressed ? 5 : 0 }] }}>
                  <LinearGradient colors={["rgba(255,255,255,0.5)", "rgba(255,255,255,0.08)", "rgba(255,255,255,0)"]} locations={[0, 0.46, 0.47]} style={StyleSheet.absoluteFill} />
                  <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: marked ? C.ink : C.gem }}>
                    <Text style={{ fontFamily: F.big, fontSize: 19, color: marked ? C.cream : C.ink }}>{binary ? (index === 0 ? "T" : "F") : String.fromCharCode(65 + index)}</Text>
                  </View>
                  <View style={{ flexShrink: 1, flexGrow: binary && !marked ? 0 : 1 }}>{math && !binary ? <MathText source={text} size={21} /> : <Text style={{ fontFamily: binary ? F.big : F.firm, fontSize: binary ? 23 : 18, lineHeight: binary ? 27 : 23, color: C.ink }}>{text}</Text>}</View>
                  {(right || wrong) && <Text style={{ overflow: "hidden", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: C.ink, fontFamily: F.firm, fontSize: 15, color: C.cream }}>{right ? "Right answer" : "Your pick"}</Text>}
                </View>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** What the answer was and why, in a line or two, with the page it came from one tap away. */
export function Why({ question, result, said, onNext }: { question: RunQuestion; result: RunResult; said: string; onNext: () => void }) {
  const [source, setSource] = useState(false), right = result.isCorrect, choosing = usesChoices(question.kind), worked = whySteps(result.explanation ?? "", right), pages = result.citations ?? [];
  return (
    <Animated.View entering={FadeInUp.duration(220)}>
      <Tablet style={{ gap: 11 }}>
        <Title style={{ color: right ? C.gemLip : C.emberLip }}>{resultHeading(right)}</Title>
        {!right && !choosing && said ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}><Body>You said:</Body><Told text={said} /></View> : null}
        {!right && !worked && !choosing && result.expectedAnswer ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}><Body>Answer:</Body><Told text={result.expectedAnswer} /></View> : null}
        {!right && result.confidence === 3 && <Body style={{ fontFamily: F.firm }}>{SURE_WRONG_LINE}</Body>}
        {worked ? <Steps steps={worked} /> : <Body>{oneLine(result.explanation || result.feedback)}</Body>}
        {source && pages.map((page, i) => <Body key={i} style={{ color: C.soft }}>{page.documentName}{page.pageNumber ? `, ${page.pageLabel ?? "page"} ${page.pageNumber}` : ""}</Body>)}
        <Key size="big" slant wide tone={right ? "gem" : "gold"} label="Next" onPress={onNext} style={{ marginTop: 4 }} />
        {pages.length > 0 && (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: source }} onPress={() => setSource(!source)} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: F.firm, fontSize: 16, color: C.gemLip }}>{source ? "Hide the page" : "Where it says so"}</Text>
          </Pressable>
        )}
      </Tablet>
    </Animated.View>
  );
}
