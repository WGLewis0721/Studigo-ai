import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { FIRST, NEXT, ON_LINES, PART_NAMES, TABS, firstLine, readWorn, shelves, type Choice, type ClosetCounts, type Worn } from "@/lib/closet";
import { itemKey, itemName } from "@/lib/skins";
import { useHome } from "~/lib/facts";
import { change, lookAt, play, useHim } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { TOWER } from "~/ui/art";
import { ItemArt, Swatch } from "~/ui/item-art";
import { Key, Plate, Round, Says, SoundKey, Tablet } from "~/ui/kit";
import { C, F, useScreen } from "~/ui/theme";
import { Waiting } from "~/ui/waiting";

export default function ClosetScreen() {
  const { data, fresh, failed, reload } = useHome();
  return data?.closet ? <Closet counts={data.closet} /> : <Waiting failed={failed || fresh} onRetry={() => void reload()} />;
}

/** Inside his tower. Tap something and he has it on: there is nothing to confirm, and a change that could not be saved goes back the way it was. */
function Closet({ counts }: { counts: ClosetCounts }) {
  const { safe, wide, roomy, short } = useScreen(), router = useRouter(), worn = readWorn(useHim((him) => him.worn)), words = useHim((him) => him.words), open = shelves(counts);
  const [view, setView] = useState({ w: 0, h: 0 }), [tab, setTab] = useState<Choice>("palette"), [says, setSays] = useState(() => firstLine(open.goggles, Boolean(worn))), [news, setNews] = useState<"achievement" | null>(null);
  const last = useRef<Worn>(worn ?? FIRST), kept = useRef<Worn | null>(worn), turn = useRef(0), told = useRef(0), next = useRef<View>(null), skin = worn ?? last.current;

  async function put(now: Worn | null) {
    const mine = ++turn.current;
    if (now) last.current = now;
    change({ worn: now && itemKey(now) });
    const saved = await fetch("/api/closet", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ worn: now && itemKey(now) }) }).then((response) => response.ok, () => false);
    if (saved) kept.current = now;
    else if (mine === turn.current) { change({ worn: kept.current && itemKey(kept.current) }); if (kept.current) last.current = kept.current; setSays("That didn't save. Tap it again."); }
  }
  function toggle() {
    if (!open.goggles) { play("notYet"); return setSays("Win your first gem and these are ours."); }
    play(worn ? "next" : "pick"); setNews(worn ? null : "achievement"); setSays(worn ? "Fine. Wind in the ears." : "Goggles on. Let's go.");
    void put(worn ? null : last.current);
  }
  function choose(id: string) {
    play("pick"); setNews(worn ? null : "achievement"); setSays(`${PART_NAMES[tab](id)}! ${ON_LINES[told.current++ % ON_LINES.length]}`);
    void put({ ...skin, [tab]: id } as Worn);
  }

  const ids: readonly string[] = tab === "palette" ? open.palettes : tab === "pattern" ? open.patterns : open.finishes, thing = roomy ? 104 : short ? 62 : 76, pick = roomy ? 76 : short ? 54 : 62;
  // The picture is 2 by 3. The round stone is 67% of the way down, and it stays in sight whatever is cut off.
  const art = Math.max(view.w, view.h * (wide ? 0.86 : 0.78)), high = art * 1.5, sunk = high * (wide ? 0.21 : 0.13), him = art * (short ? 0.62 : 0.71);
  const choices = [
    ...ids.map((id) => (
      <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: skin[tab] === id }} accessibilityLabel={PART_NAMES[tab](id)} onPress={() => choose(id)}
        style={({ pressed }) => ({ width: pick, height: pick, alignItems: "center", justifyContent: "center", borderRadius: pick / 2, borderWidth: 4, borderColor: skin[tab] === id ? C.gem : "transparent", transform: [{ scale: pressed ? 0.92 : 1 }] })}>
        <Swatch skin={{ ...skin, [tab]: id }} size={pick - 12} />
      </Pressable>
    )),
    ...(open.more[tab] ? [(
      <Pressable key="next" ref={next} accessibilityRole="button" accessibilityLabel="The next one. How do I get it?" onPress={() => { play("notYet"); setSays(NEXT[tab]); next.current?.measureInWindow((x, y, w, h) => lookAt(x + w / 2, y + h / 2)); }}
        style={{ width: pick, height: pick, alignItems: "center", justifyContent: "center", borderRadius: pick / 2, borderWidth: 3, borderStyle: "dashed", borderColor: C.stoneLip }}>
        <Text style={{ fontFamily: F.big, fontSize: 26, color: "#7a4a1e" }}>?</Text>
      </Pressable>
    )] : [])
  ];

  const panel = (
    <Tablet style={{ width: "100%", maxWidth: 680, alignSelf: "center", alignItems: "center", gap: 10, padding: roomy ? 18 : 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: Boolean(worn) }} accessibilityLabel={open.goggles ? itemName(skin) : "Goggles. Win a gem to open them"} onPress={toggle}
          style={({ pressed }) => ({ width: thing, height: thing, alignItems: "center", justifyContent: "center", borderRadius: 20, overflow: "hidden", backgroundColor: worn ? "#fff" : "rgba(168,113,63,0.2)", borderWidth: 4, borderColor: worn ? C.gem : "transparent", transform: [{ scale: pressed ? 0.94 : 1 }] })}>
          {/* the goggles are drawn along the bottom of their picture */}
          <View style={{ transform: [{ translateY: -thing * 0.22 }] }}><ItemArt item={skin} size={thing - 10} faint={!open.goggles} /></View>
        </Pressable>
        {open.goggles && (
          <View accessibilityLabel="What to change" accessibilityRole="tablist" style={{ flexDirection: "row", gap: 2, flexShrink: 1 }}>
            {TABS.map(({ id, label }) => (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} onPress={() => { play("tap"); setTab(id); }} style={{ minHeight: roomy ? 56 : 48, justifyContent: "center", paddingHorizontal: roomy ? 20 : short ? 9 : 12, borderRadius: 14, backgroundColor: tab === id ? C.plum : "transparent" }}>
                <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: F.big, fontSize: roomy ? 21 : 17, color: tab === id ? C.cream : C.ink }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
      {!open.goggles ? <Key slant sound="next" label="Win a gem" onPress={() => router.dismissTo("/")} style={{ marginBottom: 12 }} />
        : wide ? <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>{choices}</View>
        : <ScrollView key={tab} horizontal showsHorizontalScrollIndicator={false} style={{ alignSelf: "stretch" }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", gap: 8, paddingHorizontal: 6, paddingVertical: 4 }}>{choices}</ScrollView>}
    </Tablet>
  );

  return (
    <View style={{ flex: 1, flexDirection: wide ? "row" : "column", backgroundColor: "#2b1620" }}>
      <View onLayout={(event) => setView({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height })} style={{ flex: wide ? 1.15 : 1, overflow: "hidden" }}>
        <Image source={TOWER} style={{ position: "absolute", left: (view.w - art) / 2, bottom: -sunk, width: art, height: high }} contentFit="cover" />
        {view.w > 0 && <Studigo width={him} height={him} news={news} style={{ position: "absolute", left: (view.w - him) / 2, bottom: high * 0.291 - sunk }} />}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 14, paddingTop: safe.top + 10 }}>
          <Round icon="back" label="Back to your island" sound="next" onPress={() => router.dismissTo("/")} /><Plate size={18}>Closet</Plate><SoundKey />
        </View>
        <View pointerEvents="none" style={{ alignItems: "center", marginTop: short ? 6 : 12, paddingHorizontal: 16 }}><Says>{words ?? says}</Says></View>
      </View>
      {wide ? (
        <View style={{ flex: 1, borderLeftWidth: 12, borderColor: "#d19a3c" }}>
          <View style={[StyleSheet.absoluteFill, { flexDirection: "row" }]}>{Array.from({ length: 6 }, (_, i) => <LinearGradient key={i} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} colors={["#0a3f49", "#11666c", "#1b8582", "#0a3f49"]} locations={[0, 0.3, 0.55, 1]} style={{ flex: 1 }} />)}</View>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, paddingRight: 24 + safe.right }}>{panel}</ScrollView>
        </View>
      ) : <View style={{ marginTop: -26, marginHorizontal: 10, marginBottom: safe.bottom + 10 }}>{panel}</View>}
    </View>
  );
}
