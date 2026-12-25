import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { play } from "~/studigo/him";
import { Round, Title } from "./kit";
import { C, F, useScreen } from "./theme";

const two = (n: number) => String(n).padStart(2, "0");
/** One month at a time, from today on. `value` is a day like 2027-01-14. */
export function DayPicker({ value, onPick }: { value: string | null; onPick: (day: string) => void }) {
  const { grow } = useScreen(), now = new Date(), today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`, from = value && value > today ? value : today;
  const [month, setMonth] = useState(Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1), year = Math.floor(month / 12), at = month % 12;
  const first = new Date(year, at, 1), cells = [...Array<number>(first.getDay()).fill(0), ...Array.from({ length: new Date(year, at + 1, 0).getDate() }, (_, i) => i + 1)], start = now.getFullYear() * 12 + now.getMonth();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 * grow }}>
        {month > start ? <Round icon="back" label="Month before" onPress={() => setMonth(month - 1)} /> : <View style={{ width: 48 * grow }} />}
        <Title size={20}>{first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</Title>
        <View style={{ transform: [{ scaleX: -1 }] }}><Round icon="back" label="Next month" onPress={() => setMonth(month + 1)} /></View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {["S", "M", "T", "W", "T", "F", "S"].map((name, i) => <Text key={i} accessible={false} style={{ width: "14.28%", fontFamily: F.firm, fontSize: 15 * grow, color: C.soft, textAlign: "center" }}>{name}</Text>)}
        {cells.map((day, i) => {
          const date = `${year}-${two(at + 1)}-${two(day)}`, past = date <= today, on = date === value;
          return day ? (
            <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: on, disabled: past }} accessibilityLabel={new Date(year, at, day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} disabled={past} onPress={() => { play("pick"); onPick(date); }}
              style={{ width: "14.28%", height: 46 * grow, alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 42 * grow, height: 42 * grow, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: on ? C.gem : "transparent" }}><Text maxFontSizeMultiplier={1.2} style={{ fontFamily: past ? F.read : F.name, fontSize: 18 * grow, color: past ? "#a998bd" : C.ink }}>{day}</Text></View>
            </Pressable>
          ) : <View key={i} style={{ width: "14.28%", height: 46 * grow }} />;
        })}
      </View>
    </View>
  );
}
