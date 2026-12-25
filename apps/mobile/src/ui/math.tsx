import { Fragment } from "react";
import { Text, View, type TextStyle } from "react-native";
import { readMathAsk, type MathStep } from "@/lib/math-question";
import { mathPieces, spokenMath } from "@/lib/math-view";
import { C, F, useScreen } from "./theme";

const Run = ({ text, style }: { text: string; style: TextStyle }) => <Text style={style}>{text.split(/([a-z])/i).map((part, i) => i % 2 ? <Text key={i} style={{ fontStyle: "italic" }}>{part}</Text> : <Fragment key={i}>{part}</Fragment>)}</Text>;

/** Math drawn as math, and read aloud in words. */
export function MathText({ source, size = 24, color = C.ink }: { source: string; size?: number; color?: string }) {
  const style: TextStyle = { fontFamily: F.name, fontSize: size, lineHeight: size * 1.3, color }, small = { ...style, fontSize: size * 0.8, lineHeight: size };
  return (
    <View accessible accessibilityLabel={spokenMath(source)} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
      {mathPieces(source).map((piece, i) => piece.kind === "fraction" ? (
        <View key={i} style={{ alignItems: "center", marginHorizontal: 3 }}>
          <Run text={piece.top} style={small} /><View style={{ alignSelf: "stretch", height: Math.max(2, size / 12), backgroundColor: color }} /><Run text={piece.bottom} style={small} />
        </View>
      ) : <Run key={i} text={piece.text} style={style} />)}
    </View>
  );
}
const LOOKS_LIKE_MATH = /^[a-z]?[\d\s.,/=+-]*$/i;
export const isMath = (text: string) => /\d/.test(text) && LOOKS_LIKE_MATH.test(text);

const Slot = ({ typed, size }: { typed: string; size: number }) => (
  <View style={{ minWidth: size * 2, paddingHorizontal: 10, marginHorizontal: 6, borderBottomWidth: 4, borderColor: C.gem, borderRadius: 8, backgroundColor: typed ? "#d8fbf4" : C.cream2, alignItems: "center" }}>
    {typed && isMath(typed) ? <MathText source={typed} size={size} /> : <Text style={{ fontFamily: F.name, fontSize: size, lineHeight: size * 1.3, color: typed ? C.ink : C.soft }}>{typed || "?"}</Text>}
  </View>
);

/** The question. A blank, or the unknown in a math question, fills in as the child types. */
export function Prompt({ prompt, typed, size }: { prompt: string; typed: string; size: number }) {
  const ask = readMathAsk(prompt), words: TextStyle = { fontFamily: F.big, fontSize: size, lineHeight: size * 1.22, letterSpacing: -0.3, color: C.ink };
  if (!ask) {
    const [before, after] = prompt.split("____");
    return <Text accessibilityRole="header" style={words}>{before}{after !== undefined && <Text style={{ color: typed ? C.gemLip : C.soft, textDecorationLine: "underline" }}>{typed || " ? "}</Text>}{after}</Text>;
  }
  const under = ask.blank !== null && ask.blank !== "=", big = size * 1.25;
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={{ ...words, fontSize: size * 0.85, lineHeight: size }}>{ask.lead}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
        <MathText source={ask.claim !== null && !ask.claim.includes("=") ? `${ask.math} = ${ask.claim}` : ask.math} size={big} />
        {ask.blank === "=" && <><Text style={{ ...words, fontSize: big }}> =</Text><Slot typed={typed} size={big} /></>}
      </View>
      {under && <View style={{ flexDirection: "row", alignItems: "center" }}><MathText source={ask.blank!} size={big} /><Slot typed={typed.replace(/^[a-z]\s*=\s*/i, "")} size={big} /></View>}
      {ask.claim?.includes("=") && <View style={{ flexDirection: "row", alignItems: "center" }}><MathText source={ask.claim} size={big} /><Text style={{ ...words, fontSize: size }}> solves it.</Text></View>}
    </View>
  );
}

export function Steps({ steps }: { steps: MathStep[] }) {
  const { grow } = useScreen();
  return (
    <View accessibilityLabel="How it works" style={{ gap: 4 }}>
      {steps.map((step, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ width: 78 * grow, fontFamily: F.firm, fontSize: 16 * grow, color: C.soft }}>{step.word}</Text><MathText source={step.math} size={22 * grow} />
        </View>
      ))}
    </View>
  );
}
