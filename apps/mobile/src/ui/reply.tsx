import { Fragment, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Line, Path, Rect, Text as Letters } from "react-native-svg";
import type { Table } from "@/lib/coach-talk";
import type { ComboPicture, MathCombo } from "@/lib/math-combo";
import type { MathModel } from "@/lib/math-model";
import { choicePlace, type MathLine, type MathView } from "@/lib/math-view";
import { Key } from "./kit";
import { MathText } from "./math";
import { Choice } from "./question";
import { RichText } from "./rich-text";
import { C, F, useScreen } from "./theme";

/** What he said, then the question that is still open. */
export function Reply({ table, size = 18, current = false, busy = false, onSend = () => {} }: { table: Table; size?: number; /** Only the newest one can be answered with its keys. */ current?: boolean; busy?: boolean; onSend?: (text: string) => void }) {
  if (table.math) return <Worked view={table.math.view} words={table.math.words} size={size} current={current} busy={busy} onSend={onSend} />;
  return (
    <View style={{ gap: 14 }}>
      {table.words ? <RichText text={table.words} size={size} /> : null}
      {table.combo && <Combo combo={table.combo} />}
      {table.model && <Model model={table.model} />}
      {table.question && <RichText text={table.question} size={size * 1.25} strong />}
    </View>
  );
}

const MARKS: Record<MathLine["mark"], { says: string; ink: string; soft: string; row: string; path: string }> = {
  ok: { says: "This line works.", ink: C.gemLip, soft: "#c9f5ec", row: "transparent", path: "M6.8 12.6 10.4 16l6.8-7.6" },
  wrong: { says: "Fix this line.", ink: C.emberLip, soft: "#fff", row: "#ffe3d3", path: "M15.8 6.4 8 14.2l-.8 3 3-.8 7.8-7.8z" },
  unclear: { says: "I couldn't check this line.", ink: "#8a5800", soft: "#fff", row: "#ffefc2", path: "M9.3 9.6a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.2.9-1.2 1.8M12 17.3v.1" },
  shown: { says: "Studigo's line.", ink: C.dusk, soft: "#eadcf8", row: "transparent", path: "M12 5.6l1.7 4.1 4.4.4-3.4 2.9 1 4.3L12 15l-3.7 2.3 1-4.3L5.9 10.1l4.4-.4z" }
};

/** His words. What is between backticks is math, and page numbers mean nothing here. */
function Words({ text, size }: { text: string; size: number }) {
  return (
    <View style={{ gap: 8 }}>
      {text.replace(/\s*\[\d+\]/g, "").split(/\n+/).filter(Boolean).map((line, i) => (
        <View key={i} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
          {line.split(/(`[^`]+`)/).flatMap((part, j) => part.startsWith("`") ? [<MathText key={j} source={part.slice(1, -1)} size={size * 1.08} />]
            : part.split(/(?<=\s)/).filter(Boolean).map((word, k) => <Text key={`${j}.${k}`} style={{ fontFamily: F.read, fontSize: size, lineHeight: size * 1.42, color: C.ink }}>{word}</Text>))}
        </View>
      ))}
    </View>
  );
}

/** The problem, the work so far with the first wrong line marked, and what to do next. */
function Worked({ view, words, size, current, busy, onSend }: { view: MathView; words: string; size: number; current: boolean; busy: boolean; onSend: (text: string) => void }) {
  const { grow } = useScreen(), place = view.practice ? "Made by Studigo" : view.source, keys = current && view.stage !== "work" && view.chips.length > 0;
  // The choices are written out in the words too, for the saved chat. While the keys show, once is enough.
  const said = keys && view.stage === "choose" ? words.split("\n").filter((line) => !/^[A-D]\) /.test(line)).join("\n") : words;
  return (
    <View style={{ gap: 12 }}>
      {view.problem && (
        <View accessibilityLabel={view.label ?? "Math problem"} style={{ padding: 14, borderRadius: 16, backgroundColor: "#fffdf6", borderWidth: 2, borderColor: "#e4cfa6" }}>
          {(view.label || place) && <Text numberOfLines={1} style={{ marginBottom: 4, fontFamily: F.read, fontSize: 15 * grow, color: C.soft }}>{view.label && <Text style={{ fontFamily: F.firm, color: C.ink }}>{view.label}  </Text>}{place}</Text>}
          <MathText source={view.problem} size={25 * grow} />
          {view.lines.length > 0 && (
            <View accessibilityLabel="Work so far" style={{ gap: 4, marginTop: 10 }}>
              {view.lines.map((line, i) => {
                const mark = MARKS[line.mark];
                return (
                  <View key={`${i}-${line.text}`} style={{ flexDirection: "row", gap: 10, paddingVertical: 4, paddingRight: 8, borderRadius: 10, backgroundColor: mark.row }}>
                    <Svg width={26} height={26} viewBox="0 0 24 24" style={{ marginTop: 3 }} accessibilityLabel={mark.says}><Circle cx={12} cy={12} r={11} fill={mark.soft} /><Path d={mark.path} fill="none" stroke={mark.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" /></Svg>
                    <View style={{ flex: 1 }}>
                      <MathText source={line.text} size={21 * grow} />
                      {line.note && <Words text={line.note} size={15 * grow} />}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}
      {said ? <Words text={said} size={size} /> : null}
      {keys && (
        <View style={{ gap: 10 }}>
          {view.chips.map((chip) => view.stage === "choose" ? (
            <Choice key={chip.label} button badge={chip.label.slice(0, 1)} name={chip.label.slice(3)} disabled={busy} onPress={() => onSend(chip.send)}>
              {choicePlace(words, chip.send) ? <Text style={{ fontFamily: F.read, fontSize: 15, color: C.ink }}>{choicePlace(words, chip.send)}</Text> : null}<MathText source={chip.label.slice(3)} size={20 * grow} />
            </Choice>
          ) : <Key key={chip.label} size="small" tone="stone" wide disabled={busy} label={chip.label} onPress={() => onSend(chip.send)} />)}
        </View>
      )}
    </View>
  );
}

/** A way to work it, one move at a time. The picture shows the same moves. */
function Combo({ combo }: { combo: MathCombo }) {
  const { grow } = useScreen(), flat = combo.columns.flatMap((column, at) => column.steps.map((_, step) => `${at}.${step}`)), last = Math.max(0, flat.length - 1), stop = combo.hideLast ? Math.max(0, last - 1) : last;
  const [lit, setLit] = useState(0), shown = Math.min(lit, stop);
  return (
    <View style={{ gap: 10 }}>
      {combo.picture && <Picture picture={combo.picture} />}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {combo.columns.map((column, at) => (
          <View key={column.title} style={{ flex: 1, gap: 6 }}>
            <Text style={{ fontFamily: F.firm, fontSize: 15 * grow, color: C.soft }}>{column.title}</Text>
            {column.steps.map((step, i) => {
              const order = flat.indexOf(`${at}.${i}`), on = order <= shown, hidden = combo.hideLast && order === last;
              return (
                <View key={step.move} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "#fffdf6", borderWidth: 2, borderColor: on ? C.gem : "transparent", opacity: on ? 1 : 0.4 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: F.firm, fontSize: 16 * grow, color: C.ink }}>{step.move}</Text>
                    {on && !hidden && step.note ? <Text style={{ fontFamily: F.read, fontSize: 15 * grow, color: C.soft }}>{step.note}</Text> : null}
                  </View>
                  <Text style={{ fontFamily: F.big, fontSize: 20 * grow, color: C.ink }}>{hidden ? "?" : step.result}</Text>
                </View>
              );
            })}
          </View>
        ))}
      </View>
      {shown < stop && <Key size="small" tone="gem" sound="next" label="Next move" onPress={() => setLit(shown + 1)} style={{ alignSelf: "flex-start" }} />}
    </View>
  );
}

const Art = ({ high, says, children }: { high: number; says?: string; children: ReactNode }) => <View accessible={Boolean(says)} accessibilityLabel={says} style={{ width: "100%", maxWidth: 460, aspectRatio: 320 / high }}><Svg width="100%" height="100%" viewBox={`0 0 320 ${high}`}>{children}</Svg></View>;
function Bar({ y, label, filled, parts }: { y: number; label?: string; filled: number; parts: number }) {
  const part = 240 / Math.max(1, parts);
  return (
    <>
      {label && <Letters x={48} y={y + 19} textAnchor="end" fontSize={14} fontFamily={F.firm} fill={C.ink}>{label}</Letters>}
      <Rect x={56} y={y} width={240} height={28} fill="#fffdf6" /><Rect x={56} y={y} width={part * Math.max(0, Math.min(parts, filled))} height={28} fill={C.gem} />
      {Array.from({ length: Math.max(0, parts - 1) }, (_, i) => <Line key={i} x1={56 + part * (i + 1)} x2={56 + part * (i + 1)} y1={y} y2={y + 28} stroke={C.ink} />)}
      <Rect x={56} y={y} width={240} height={28} fill="none" stroke={C.ink} strokeWidth={1.5} />
    </>
  );
}
/** A number line from nothing to where the jumps end. */
function Jumps({ from, jumps }: { from: number; jumps: number[] }) {
  const end = jumps.reduce((sum, jump) => sum + jump, from), at = (value: number) => 20 + (end === 0 ? 140 : (value / end) * 280), stops = jumps.map((_, i) => from + jumps.slice(0, i).reduce((sum, jump) => sum + jump, 0));
  return (
    <>
      <Line x1={20} x2={300} y1={44} y2={44} stroke={C.ink} strokeWidth={1.5} />
      {end <= 20 && Array.from({ length: end + 1 }, (_, value) => <Fragment key={value}><Line x1={at(value)} x2={at(value)} y1={36} y2={52} stroke={C.ink} strokeWidth={1.5} /><Letters x={at(value)} y={70} textAnchor="middle" fontSize={13} fontFamily={F.firm} fill={C.ink}>{value}</Letters></Fragment>)}
      {stops.map((start, i) => <Path key={i} d={`M ${at(start)} 36 Q ${(at(start) + at(start + jumps[i]!)) / 2} 4 ${at(start + jumps[i]!)} 36`} fill="none" stroke={C.gemLip} strokeWidth={2.5} />)}
    </>
  );
}
function Picture({ picture }: { picture: ComboPicture }) {
  if (picture.kind === "fraction-bar") return <Art high={picture.bars.length * 42 + 8}>{picture.bars.map((bar, i) => <Bar key={bar.label} y={6 + i * 42} {...bar} />)}</Art>;
  if (picture.kind === "number-line") return <Art high={80}><Jumps from={picture.from} jumps={picture.jumps} /></Art>;
  return (
    <View style={{ alignSelf: "flex-start", borderWidth: 1.5, borderColor: C.ink }}>
      {[picture.places, picture.start, picture.regrouped].filter((row) => row !== null).map((row, i) => (
        <View key={i} style={{ flexDirection: "row" }}>{row.map((cell, j) => <Text key={j} style={{ minWidth: 72, padding: 6, borderWidth: 0.75, borderColor: C.ink, fontFamily: i ? F.big : F.firm, fontSize: i ? 20 : 15, color: C.ink, textAlign: "center" }}>{cell}</Text>)}</View>
      ))}
    </View>
  );
}
/** A picture of a small sum, drawn from the numbers in it. */
function Model({ model }: { model: MathModel }) {
  const numbers = model.labels.map(Number);
  if (model.kind === "number-line") return <Art high={80} says={`A number line with a jump of ${numbers[0]}, then a jump of ${numbers[1]}.`}><Jumps from={0} jumps={numbers.slice(0, 2)} /></Art>;
  if (model.kind !== "fraction-bar") return null;
  const [a = 0, b = 1, c = 0, d = 1] = numbers, shared = [...Array(b * d).keys()].map((i) => i + 1).find((n) => n % b === 0 && n % d === 0)!;
  return <Art high={134} says={`Bars for ${a}/${b} and ${c}/${d}, and a third with both on it.`}><Bar y={8} label={`${a}/${b}`} filled={a} parts={b} /><Bar y={52} label={`${c}/${d}`} filled={c} parts={d} /><Bar y={96} filled={a * (shared / b) + c * (shared / d)} parts={shared} /></Art>;
}
