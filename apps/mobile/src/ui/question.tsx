import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInUp } from "react-native-reanimated";
import { readMathAsk } from "@/lib/math-question";
import { oneLine, resultHeading, usesChoices, whySteps, SURE_WRONG_LINE, type RunQuestion, type RunResult } from "@/lib/quiz-run";
import { play } from "~/studigo/him";
import { Body, Tablet, Title } from "./kit";
import { MathText, Steps, isMath } from "./math";
import { C, F, useScreen } from "./theme";

const Told = ({ text }: { text: string }) => isMath(text) ? <MathText source={text} size={20} /> : <Text style={{ flexShrink: 1, fontFamily: F.firm, fontSize: 17, lineHeight: 23, color: C.ink }}>{text}</Text>;

/** One answer to tap. `children` draw it when words are not enough. */
export function Choice({ badge, name, children, look = null, tall = false, plain = false, crossed = false, disabled = false, button = false, onPress, style }: {
  badge?: string; name: string; children?: ReactNode; look?: "picked" | "right" | "wrong" | null; /** For two side by side. */ tall?: boolean; /** Its badge is not a letter worth reading out. */ plain?: boolean; crossed?: boolean; disabled?: boolean;
  /** It acts at once, so it is a button and not something that stays picked. */ button?: boolean; onPress: () => void; style?: StyleProp<ViewStyle>;
}) {
  const { grow } = useScreen(), right = look === "right", wrong = look === "wrong", picked = look === "picked", marked = right || wrong, [face, lip] = right ? [C.gem, C.gemLip] : wrong ? [C.gold, C.goldLip] : picked ? [C.cream, C.gemLip] : [C.stone, C.stoneLip];
  return (
    <Pressable accessibilityRole={button ? "button" : "radio"} accessibilityState={button ? { disabled: disabled || crossed } : { checked: picked || wrong, disabled: disabled || crossed }} accessibilityLabel={`${badge && !plain ? `${badge}. ` : ""}${name}${right ? ". Right answer" : wrong ? ". Your pick" : crossed ? ". Not this one" : ""}`}
      disabled={disabled || crossed} onPress={() => { play("pick"); onPress(); }} style={[{ minHeight: (tall ? 118 : 62) * grow, marginBottom: 7, opacity: crossed ? 0.5 : 1 }, style]}>
      {({ pressed }) => (
        <>
          <View style={[StyleSheet.absoluteFill, { top: 7, bottom: -7, borderRadius: 18, backgroundColor: lip, boxShadow: "0px 12px 16px -8px rgba(24,8,54,0.55)" }]} />
          <View style={{ flex: 1, minHeight: 62 * grow, flexDirection: tall ? "column" : "row", alignItems: "center", justifyContent: tall ? "center" : "flex-start", gap: 12, padding: 9, paddingLeft: badge ? 9 : 18, paddingRight: 14, borderRadius: 18, overflow: "hidden", backgroundColor: face, borderWidth: picked ? 4 : 0, borderColor: C.gem, transform: [{ translateY: pressed ? 5 : 0 }] }}>
            <LinearGradient colors={["rgba(255,255,255,0.5)", "rgba(255,255,255,0.08)", "rgba(255,255,255,0)"]} locations={[0, 0.46, 0.47]} style={StyleSheet.absoluteFill} />
            {badge && <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: marked ? C.ink : C.gem }}><Text style={{ fontFamily: F.big, fontSize: 19, color: marked ? C.cream : C.ink }}>{badge}</Text></View>}
            <View style={{ flexShrink: 1, flexGrow: tall ? 0 : 1 }}>{children ?? <Text style={{ fontFamily: plain ? F.big : F.firm, fontSize: (plain ? 23 : 18) * grow, lineHeight: (plain ? 27 : 23) * grow, color: C.ink, textDecorationLine: crossed ? "line-through" : "none" }}>{name}</Text>}</View>
            {marked && <Text style={{ overflow: "hidden", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: C.ink, fontFamily: F.firm, fontSize: 15, color: C.cream }}>{right ? "Right answer" : "Your pick"}</Text>}
          </View>
        </>
      )}
    </Pressable>
  );
}

/** Where a question is answered: choices to pick, or a place to type. `correct` is set once it has been marked. */
export function Answer({ question, choice, written, locked, correct, onChoice, onWritten, onDone }: {
  question: RunQuestion; choice: number | null; written: string; locked: boolean; correct?: number | null; onChoice: (index: number) => void; onWritten: (text: string) => void; onDone: () => void;
}) {
  const { grow } = useScreen(), marked = correct !== undefined, math = Boolean(readMathAsk(question.prompt)), binary = question.kind === "true_false", long = question.kind === "short_answer";
  if (!usesChoices(question.kind)) return marked ? null : (
    <TextInput accessibilityLabel="Your answer" value={written} onChangeText={onWritten} editable={!locked} multiline={long} maxLength={long ? 1200 : 120} autoCapitalize={math ? "none" : "sentences"} autoCorrect={!math} spellCheck={!math}
      keyboardType={math ? "numbers-and-punctuation" : "default"} returnKeyType={long ? "default" : "done"} onSubmitEditing={long ? undefined : onDone} placeholder={math ? "Type a number, like 5 or 2/3" : long ? "Answer in a sentence or two" : "The missing word or phrase"} placeholderTextColor={C.soft}
      style={{ minHeight: (long ? 104 : 64) * grow, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 18, borderWidth: 4, borderColor: written ? C.gem : C.stoneLip, backgroundColor: C.cream, fontFamily: F.name, fontSize: 21 * grow, color: C.ink, textAlignVertical: long ? "top" : "center" }} />
  );
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Answer choices" style={{ flexDirection: binary ? "row" : "column", gap: 13 }}>
      {question.choices.map((text, index) => {
        const right = marked && index === correct, wrong = marked && !right && index === choice, picked = !marked && choice === index;
        if (marked && !right && !wrong) return null;
        return (
          <Choice key={index} badge={binary ? (index === 0 ? "T" : "F") : String.fromCharCode(65 + index)} name={text} plain={binary} tall={binary && !marked} look={right ? "right" : wrong ? "wrong" : picked ? "picked" : null} disabled={locked} onPress={() => onChoice(index)} style={{ flex: binary ? 1 : undefined }}>
            {math && !binary ? <MathText source={text} size={21 * grow} /> : undefined}
          </Choice>
        );
      })}
    </View>
  );
}

/** What the answer was and why, in a line or two, with the page it came from one tap away. */
export function Why({ question, result, said, heading, line, next }: { question: RunQuestion; result: Pick<RunResult, "isCorrect" | "expectedAnswer" | "explanation" | "feedback" | "citations"> & Partial<RunResult>; said: string; heading?: string; /** Said before the reason. */ line?: string; /** The key. */ next: ReactNode }) {
  const [source, setSource] = useState(false), right = result.isCorrect, choosing = usesChoices(question.kind), worked = whySteps(result.explanation ?? "", right), pages = result.citations ?? [];
  return (
    <Animated.View entering={FadeInUp.duration(220)}>
      <Tablet style={{ gap: 11 }}>
        <Title color={right ? C.gemLip : C.emberLip}>{heading ?? resultHeading(right)}</Title>
        {line && <Body firm>{line}</Body>}
        {!right && !choosing && said ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}><Body>You said:</Body><Told text={said} /></View> : null}
        {!right && !worked && !choosing && result.expectedAnswer ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}><Body>Answer:</Body><Told text={result.expectedAnswer} /></View> : null}
        {!right && result.confidence === 3 && <Body firm>{SURE_WRONG_LINE}</Body>}
        {worked ? <Steps steps={worked} /> : <Body>{oneLine(result.explanation || result.feedback)}</Body>}
        {source && pages.map((page, i) => <Body key={i} color={C.soft}>{page.documentName}{page.pageNumber ? `, ${page.pageLabel ?? "page"} ${page.pageNumber}` : ""}</Body>)}
        {next}
        {pages.length > 0 && (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: source }} onPress={() => setSource(!source)} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: F.firm, fontSize: 16, color: C.gemLip }}>{source ? "Hide the page" : "Where it says so"}</Text>
          </Pressable>
        )}
      </Tablet>
    </Animated.View>
  );
}
