import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { FIND_IDS, type FindId } from "@studigo/learning";
import { FINDS } from "@/lib/finds";
import { homeHello } from "@/lib/play-home";
import { useHome, type HomeFacts } from "~/lib/facts";
import { usePacks } from "~/lib/packs";
import { placeFor } from "~/lib/where";
import { change, play, useHim } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { ART, FOUND, ISLES } from "~/ui/art";
import { Key, Plate, Round, Says, SoundKey } from "~/ui/kit";
import { LINES } from "~/ui/lines";
import { C, useScreen } from "~/ui/theme";
import { Waiting } from "~/ui/waiting";

type Island = NonNullable<HomeFacts["island"]>;

/** What he says first. His hello comes once a day on this phone, because more often than that wears thin. */
function useLine({ play: { line, mood }, hello }: Island): string {
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!hello) return;
    const now = new Date(), day = now.toDateString();
    void AsyncStorage.getItem("hello-day").then((last) => {
      if (last === day) return;
      setSaid(homeHello(line, mood, hello.about.name, hello.recall, now));
      void AsyncStorage.setItem("hello-day", day);
    }).catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the island opens
  return said ?? line;
}

export default function Home() {
  const { data, fresh, failed, reload } = useHome();
  useEffect(() => { if (data) change({ worn: data.worn }); }, [data]);
  if (!data) return <Waiting home failed={failed} onRetry={() => void reload()} />;
  if (!data.island) return fresh ? <Redirect href="/new?first=1" /> : <Waiting home failed={failed} onRetry={() => void reload()} />;
  return <OnTheIsland island={data.island} finds={data.finds} closet={Boolean(data.closet)} late={failed && !fresh} />;
}

/** Where his wall and his tower are, in the tall picture and the wide one: left, top, width and height. */
const PLACES = { finds: [[0.09, 0.215, 0.32, 0.17], [0.09, 0.21, 0.28, 0.25]], closet: [[0.705, 0.16, 0.23, 0.24], [0.805, 0.13, 0.14, 0.36]] } as const;

function OnTheIsland({ island, finds, closet, late }: { island: Island; finds: HomeFacts["finds"]; closet: boolean; late: boolean }) {
  const { width, height, safe, wide, roomy, short, grow } = useScreen(), router = useRouter(), words = useHim((him) => him.words), hello = useLine(island), { packs } = usePacks(), packed = late && Boolean(packs?.length), [keysTop, setKeysTop] = useState(0);
  // the picture is cropped by the screen, so everything on it is placed by where it is in the picture
  const art = wide ? { w: Math.max(width, height * 1.5), ratio: 1.5 } : { w: Math.max(width * 1.18, height * 0.46), ratio: 2 / 3 }, high = art.w / art.ratio;
  const left = (width - art.w) / 2, top = wide ? (height - high) / 2 : 0, tall = roomy ? Math.min(330, height * 0.27) : short ? 170 : 206;
  // with his words under him he stands far enough up for three lines of them
  const over = short || wide, feet = Math.min(top + high * (wide ? 0.62 : short ? 0.57 : 0.535), (keysTop || height) - (over ? 14 : 118 * grow));
  // he takes the taps where he stands, so on a narrow screen his box keeps clear of the names
  const box = tall * (wide ? 1.3 : short ? 0.95 : 1);
  const spot = (at: (typeof PLACES)[keyof typeof PLACES]) => { const [x, y, w, h] = at[wide ? 1 : 0]; return { left: Math.max(6, left + art.w * x), top: top + high * y, width: art.w * w, height: high * h }; };
  const line = late ? LINES.oldCopy : words ?? hello;

  return (
    <View style={{ flex: 1, overflow: "hidden", backgroundColor: C.night }}>
      <Image source={wide ? ART.homeWide : ART.homeTall} style={{ position: "absolute", left, top, width: art.w, height: high }} contentFit="cover" priority="high" />
      <LinearGradient colors={["rgba(31,17,71,0)", "rgba(31,17,71,0.8)", C.night]} locations={[0, 0.6, 1]} style={{ position: "absolute", left: 0, right: 0, top: wide ? "60%" : top + high * 0.62, ...(wide ? { bottom: 0 } : { height: high * 0.38 + 1 }) }} pointerEvents="none" />
      {finds && <Wall found={finds.map((find) => find.id)} art={art.w} left={left} top={top} high={high} wide={wide} />}
      {finds && <Place name="Your finds" onPress={() => router.push("/finds")} style={spot(PLACES.finds)} label={over ? wide ? "under" : "corner" : "over"} />}
      {closet && <Place name="Closet" onPress={() => router.push("/closet")} style={spot(PLACES.closet)} />}

      <View style={{ position: "absolute", left: (width - box) / 2, top: feet - tall * 0.94 }}>
        <Studigo pose="wave" width={box} height={tall} news="sessionReturn" />
      </View>
      <View pointerEvents="none" style={[{ position: "absolute", left: 16, right: 16, alignItems: "center" }, over ? { bottom: height - (feet - tall * 0.96) } : { top: feet + 14 }]}>
        <Says tail={over ? "down" : "up"} most={330}>{line}</Says>
      </View>

      <View pointerEvents="box-none" style={{ position: "absolute", left: 14, right: 14, top: safe.top + 10, flexDirection: "row", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", gap: 10 }}><SoundKey />{island.hello && <Round icon="face" label="About me" onPress={() => router.push("/about-me")} />}</View>
        <Round icon="people" label="For grown-ups" onPress={() => router.push("/grown-ups")} />
      </View>

      <View onLayout={(event) => setKeysTop(event.nativeEvent.layout.y)} style={{ position: "absolute", left: 0, right: 0, bottom: safe.bottom + 10, alignItems: "center", gap: short ? 8 : 16 }}>
        <Key size="big" slant sound="portal" label={packed ? "Study pack" : island.play.go.label} note={packed ? "Works with no internet" : island.play.go.note} onPress={() => router.push(packed ? "/pack" : placeFor(island.play.go.href))} style={{ width: Math.min(roomy ? 380 : 320, width * 0.84) }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Your classes" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "flex-start", gap: 6, paddingHorizontal: 14 }}>
          {island.islands.map((item) => (
            <Isle key={item.id} name={item.title} onPress={() => { play("next"); router.push({ pathname: "/class/[roomId]", params: { roomId: item.id } }); }}>
              <Image source={ISLES[item.island]} style={{ width: roomy ? 112 : 88, height: roomy ? 112 : 88 }} contentFit="contain" />
            </Isle>
          ))}
          <Isle name="New class" onPress={() => { play("pick"); router.push("/new"); }}>
            <View style={{ width: roomy ? 112 : 88, height: roomy ? 112 : 88, alignItems: "center", justifyContent: "center" }}>
              <Svg width={62} height={62} viewBox="0 0 64 64" fill="none" stroke={C.cream} strokeWidth={5} strokeLinecap="round"><Path d="M32 6 54 19v26L32 58 10 45V19z" strokeDasharray="9 9" /><Path d="M32 23v18M23 32h18" /></Svg>
            </View>
          </Isle>
        </ScrollView>
      </View>
    </View>
  );
}

/** Somewhere to go that is drawn in the picture, with its name on it. */
function Place({ name, onPress, style, label = "under" }: { name: string; onPress: () => void; style: ViewStyle; /** Where the name fits without him or his words on top of it. */ label?: "under" | "over" | "corner" }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={() => { play("tap"); onPress(); }} style={({ pressed }) => [{ position: "absolute", justifyContent: label === "over" ? "flex-start" : "flex-end", alignItems: label === "corner" ? "flex-start" : "center", transform: [{ scale: pressed ? 0.97 : 1 }] }, style]}>
      <View style={label === "over" ? { marginTop: -12 } : { marginBottom: -18 }}><Plate lines={1}>{name}</Plate></View>
    </Pressable>
  );
}

function Isle({ name, onPress, children }: { name: string; onPress: () => void; children: React.ReactNode }) {
  const { roomy } = useScreen();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onPress} style={({ pressed }) => ({ width: roomy ? 150 : 116, alignItems: "center", transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      {children}
      <Plate size={roomy ? 16 : 15}>{name}</Plate>
    </Pressable>
  );
}

/** Where the shelves are, down the tall picture and the wide one. */
const TOP_ROW = [0.314, 0.336], LOW_ROW = [0.37, 0.444];
/** The eight alcoves in the picture, in percent of it, with what has turned up standing in them. */
function Wall({ found, art, left, top, high, wide }: { found: FindId[]; art: number; left: number; top: number; high: number; wide: boolean }) {
  const size = art * (wide ? 0.045 : 0.049);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible accessibilityLabel={found.length ? `Your finds: ${found.map((id) => FINDS[id].name).join(", ")}` : undefined}>
      {found.map((id) => {
        const at = FIND_IDS.indexOf(id), x = wide ? 0.1315 + (at % 4) * 0.0698 : 0.124 + (at % 4) * 0.0738, y = at < 4 ? TOP_ROW : LOW_ROW;
        return <Image key={id} source={FOUND[id]} style={{ position: "absolute", left: left + art * x - size / 2, top: top + high * y[wide ? 1 : 0]! - size, width: size, height: size }} contentFit="contain" />;
      })}
    </View>
  );
}
