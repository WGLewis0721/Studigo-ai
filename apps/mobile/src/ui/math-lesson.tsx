import { Fragment, useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import type { MathLesson } from "@/lib/math-lesson";
import { MATH_START, mathNext, mathNow, mathTap } from "@/lib/math-lesson-run";
import { play } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { Key, Says, Tablet } from "./kit";
import { Listen } from "./listen";
import { MathText } from "./math";
import { Choice } from "./question";
import { C, F, useScreen } from "./theme";

const plain = (text: string) => text.replace(/`/g, "");
/** His words, with the math in them drawn as math. */
const Words = ({ text }: { text: string }) => (
  <View accessible accessibilityLabel={plain(text)} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
    {text.split(/(`[^`]+`)/).flatMap((part, i) => part.startsWith("`") ? [<MathText key={i} source={part.slice(1, -1)} size={18} />]
      : part.split(/(?<=\s)/).filter(Boolean).map((word, j) => <Text key={`${i}.${j}`} style={{ fontFamily: F.firm, fontSize: 17, lineHeight: 24, color: C.soft }}>{word}</Text>))}
  </View>
);

/** He works one while the student watches, then they do one like it together. */
export function MathLessonPlay({ math, busy, onDone }: { math: MathLesson; busy: boolean; onDone: () => void }) {
  const { safe, wide, short, roomy, grow } = useScreen(), [place, setPlace] = useState(MATH_START), scroll = useRef<ScrollView>(null), tall = short ? 110 : roomy ? 220 : 150;
  const now = mathNow(math, place), watching = place.part === "watch", lines = [now.start, ...now.lines];
  useEffect(() => { const timer = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60); return () => clearTimeout(timer); }, [place]);

  function next() {
    const after = mathNext(math, place);
    if (!after) return onDone();
    play("next"); setPlace(after);
  }
  function tap(index: number) {
    const after = mathTap(math, place, index);
    if (after === place) return;
    play(after.last === "right" ? "right" : "notYet"); setPlace(after);
  }

  return (
    <View style={{ flex: 1, flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "stretch", gap: wide ? 28 : 0, width: "100%", maxWidth: wide ? 1080 : 620 * grow, alignSelf: "center", paddingHorizontal: 14, paddingBottom: safe.bottom + 10 }}>
      <View style={{ flex: wide ? 0.7 : undefined, flexDirection: wide ? "column-reverse" : "row", alignItems: "center", gap: 8, minHeight: tall, marginBottom: wide ? 0 : -14 }}>
        <Studigo key={place.part} pose={now.over ? "celebrate" : "read"} width={tall * 1.1} height={tall} framing={wide ? "stage" : "behind"} working={!now.over} company={now.key ? null : `${place.done}:${place.crossed.length}`} news={place.last === "right" ? "correct" : place.last === "wrong" ? "wrong" : null} />
        <Says tail="none" most={360} style={{ flexShrink: 1, marginBottom: wide ? 0 : 20 }}>{plain(now.bubble)}</Says>
      </View>
      <View style={{ flex: 1, justifyContent: wide ? "center" : "flex-start", gap: 14 }}>
        <Tablet style={{ flexShrink: 1, padding: 0, overflow: "hidden" }}>
          <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, gap: 8 }}>
            <Text accessibilityRole="header" style={{ fontFamily: F.firm, fontSize: 16, color: C.soft }}>{watching ? `Like number ${math.like.number} on ${math.like.page ? `page ${math.like.page}` : "your page"}` : "Your turn"}</Text>
            {lines.map((line, at) => {
              const newest = at === lines.length - 1;
              return (
                <Fragment key={`${place.part}${at}`}>
                  {watching && now.move && newest && <Words text={now.move} />}
                  <Animated.View entering={at > 0 && newest ? FadeInDown.duration(220) : undefined} style={{ alignSelf: "flex-start", paddingVertical: 3, paddingHorizontal: at > 0 && newest ? 10 : 0, borderRadius: 12, backgroundColor: at > 0 && newest ? "#d5f6ef" : "transparent", opacity: at < lines.length - (watching && at ? 2 : 1) ? 0.62 : 1 }}><MathText source={line} size={27 * grow} /></Animated.View>
                </Fragment>
              );
            })}
            {!watching && now.move && <Words text={now.move} />}
            {now.check && <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 4 }}><Text style={{ fontFamily: F.firm, fontSize: 17, color: C.gemLip }}>Check it:</Text><MathText source={now.check} size={21 * grow} /></View>}
          </ScrollView>
        </Tablet>
        <View style={{ minHeight: wide || short ? 0 : 236, gap: 12, alignItems: "center" }}>
          {now.choices.length > 0 && (
            <View accessibilityLabel="Which line comes next?" style={{ alignSelf: "stretch", gap: 11 }}>
              {now.choices.map((choice, i) => <Choice button key={`${place.part}${place.done}${i}`} name={plain(choice.line)} crossed={place.crossed.includes(i)} onPress={() => tap(i)}><MathText source={choice.line} size={22 * grow} /></Choice>)}
            </View>
          )}
          {now.key && <Key size="big" slant label={now.key} disabled={busy} onPress={next} style={{ minWidth: 260 }} />}
          <Listen key={`${place.part}${place.done}${place.crossed.length}`} text={plain(`${now.move ?? ""} ${now.bubble}`)} />
        </View>
      </View>
    </View>
  );
}
