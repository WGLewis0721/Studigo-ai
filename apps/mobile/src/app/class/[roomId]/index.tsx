import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { FadeIn, SlideInUp, ZoomIn } from "react-native-reanimated";
import { mapPath, padLine } from "@/lib/play-map";
import type { MapTopic } from "@/lib/play-class";
import { useClass, type ClassFacts } from "~/lib/facts";
import { placeFor } from "~/lib/where";
import { play } from "~/studigo/him";
import { ISLES, PADS } from "~/ui/art";
import { ItemArt } from "~/ui/item-art";
import { Body, Key, Plate, Round, Says, Sky, SoundKey, Title } from "~/ui/kit";
import { LINES } from "~/ui/lines";
import { Sheet } from "~/ui/sheet";
import { C, useScreen } from "~/ui/theme";
import { Waiting } from "~/ui/waiting";

/** A class is an island. Every topic is a pad on the trail, and Studigo stands on the one to do now. */
export default function ClassMap() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>(), { data, fresh, failed, reload } = useClass(roomId);
  return data ? <Trail roomId={roomId} facts={data} late={failed && !fresh} /> : <Waiting failed={failed} onRetry={() => void reload()} />;
}

const STANDING = require("../../../../../web/public/mascot/companion/full/center.webp");

function Trail({ roomId, facts, late }: { roomId: string; facts: ClassFacts; late: boolean }) {
  const { title, island, play: { topics, nowId, line, go: next }, testLabel } = facts, { width, safe, roomy, grow } = useScreen(), router = useRouter();
  const trail = Math.min(width, roomy ? 620 : 560), pad = roomy ? 160 : 128, spots = mapPath(topics.length), at = topics.findIndex((topic) => topic.id === nowId), known = at >= 0, here = spots[known ? at : 0]!, last = spots.at(-1)!;
  const scroller = useRef<ScrollView>(null), [view, setView] = useState(0), [picked, setPicked] = useState<MapTopic | null>(null);
  /** Gems that were already here sit still. One that arrives later drops in, once. */
  const [arrived] = useState(() => new Set(topics.filter((topic) => topic.gem).map((topic) => topic.id)));
  const newest = topics.findLastIndex((topic) => topic.gem && !arrived.has(topic.id)), wonY = newest < 0 ? null : spots[newest]!.y;
  const empty = !topics.length, x = (percent: number) => (trail * percent) / 100;

  useEffect(() => {
    if (view) scroller.current?.scrollTo({ y: Math.max(0, (wonY === null ? here.y : (wonY + here.y) / 2) + 66 - view / 2), animated: wonY !== null });
  }, [view, here.y, wonY]);
  useEffect(() => { if (wonY !== null) play("pop", 2); }, [wonY]);

  const start = (what: "lesson" | "quiz", topic: string) => { setPicked(null); router.push({ pathname: `/class/[roomId]/${what}`, params: { roomId, topic } }); };
  const go = (what: "bag" | "talk" | "test") => router.push({ pathname: `/class/[roomId]/${what}`, params: { roomId } }), bag = () => go("bag"), tests = topics.length > 1;

  return (
    <View style={{ flex: 1 }}>
      <Sky />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: safe.top + 10, paddingBottom: 8 }}>
        <Round icon="back" label="Back to your islands" sound="next" onPress={() => router.dismissTo("/")} />
        <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 }}>
          <Image source={ISLES[island]} style={{ width: 44, height: 44 }} contentFit="contain" />
          <Plate size={17} style={{ flexShrink: 1 }}>{title}</Plate>
        </View>
        <SoundKey />
      </View>

      <ScrollView ref={scroller} style={{ flex: 1 }} onLayout={(event) => setView(event.nativeEvent.layout.height)} showsVerticalScrollIndicator={false} contentContainerStyle={{ alignItems: "center", flexGrow: 1, justifyContent: "center" }}>
        <View style={{ width: trail, height: (empty ? here.y : last.y) + 230 }}>
          {topics.flatMap((_, i) => [0.83, 0.9, 0.96].map((far) => (
            <View key={`${i}-${far}`} style={{ position: "absolute", width: 11, height: 11, borderRadius: 6, left: x(spots[i]!.x + (spots[i + 1]!.x - spots[i]!.x) * far) - 5, top: spots[i]!.y + (spots[i + 1]!.y - spots[i]!.y) * far - 5, backgroundColor: known && i >= at ? "rgba(255,246,227,0.75)" : C.gold }} />
          )))}
          {empty && <Image source={PADS.asleep} style={{ position: "absolute", left: x(here.x) - pad / 2, top: here.y, width: pad, height: pad }} contentFit="contain" />}
          {topics.map((topic, i) => {
            const spot = spots[i]!, room = roomy ? 200 : 150;
            return (
              <Pressable key={topic.id} accessibilityRole="button" accessibilityLabel={`${topic.title}${topic.gem ? ", with its gem" : ""}. ${padLine(topic.state)}`} onPress={() => { play("tap"); setPicked(topic); }}
                style={({ pressed }) => ({ position: "absolute", left: x(spot.x) - room / 2, top: spot.y, width: room, alignItems: "center", transform: [{ scale: pressed ? 0.96 : 1 }] })}>
                {i === at && <View style={{ position: "absolute", top: pad * 0.2, width: pad * 0.86, height: pad * 0.6, borderRadius: pad, backgroundColor: "rgba(255,224,138,0.35)", boxShadow: "0px 0px 34px 12px rgba(255,200,61,0.55)" }} />}
                <Image source={PADS[topic.state]} style={{ width: pad, height: pad, opacity: known && i > at ? 0.86 : 1 }} contentFit="contain" />
                {topic.gem && <Animated.View entering={arrived.has(topic.id) ? undefined : SlideInUp.springify().damping(13)} style={{ position: "absolute", top: -14, left: room / 2 + pad * 0.22 }}><ItemArt item={topic.gem} size={roomy ? 56 : 46} /></Animated.View>}
                <Plate style={{ marginTop: 2 }}>{topic.title}</Plate>
              </Pressable>
            );
          })}
          {!empty && (
            <Pressable accessibilityRole={tests ? "button" : undefined} disabled={!tests} accessibilityLabel={tests ? `Test day${testLabel ? `, ${testLabel.toLowerCase()}` : ""}. Try a practice test.` : `Test day. ${testLabel ?? "Up ahead"}`} onPress={() => { play("pick"); go("test"); }}
              style={({ pressed }) => ({ position: "absolute", left: x(last.x) - 75, top: last.y, width: 150, alignItems: "center", transform: [{ scale: pressed ? 0.96 : 1 }] })}>
              <Image source={PADS.gate} style={{ width: pad, height: pad, opacity: 0.9 }} contentFit="contain" />
              <Plate note={testLabel ?? (tests ? "Try it out" : "Up ahead")} style={{ marginTop: 2 }}>Test day</Plate>
            </Pressable>
          )}
          <Animated.View key={nowId ?? "first"} entering={ZoomIn.springify().damping(12)} pointerEvents="none" style={{ position: "absolute", left: x(here.x) - 54, top: here.y - 42 + (pad - 128) * 0.35, width: 108, height: 108 }}>
            <Image source={STANDING} style={{ width: 108, height: 108 }} contentFit="contain" contentPosition="bottom" />
          </Animated.View>
        </View>
      </ScrollView>

      <View style={{ alignItems: "center", gap: 18, paddingHorizontal: 14, paddingTop: 6, paddingBottom: safe.bottom + 10 }}>
        <Says tail="none">{late ? LINES.oldCopy : line}</Says>
        {empty ? <Key size="big" slant sound="pick" label="Add a page" note="Then I'll build the trail" onPress={bag} style={{ width: Math.min(340, width * 0.84) }} /> : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, width: "100%", maxWidth: 440 * grow }}>
            <Round icon="talk" label="Ask Studigo" onPress={() => go("talk")} />
            <Key size="big" slant sound="pick" label={next.label} note={next.note} onPress={() => router.push(placeFor(next.href))} style={{ flex: 1 }} />
            <Round icon="bag" label="My stuff" onPress={bag} />
          </View>
        )}
      </View>

      <Sheet open={Boolean(picked)} onClose={() => setPicked(null)} label={picked?.title ?? ""}>
        {picked && (
          <Animated.View entering={FadeIn} style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              {picked.gem && <ItemArt item={picked.gem} size={84} label />}
              <Title style={{ flex: 1 }}>{picked.title}</Title>
            </View>
            <Body>{padLine(picked.state)}</Body>
            {(picked.state === "asleep" ? ["Show me how", "Try it myself"] : ["Try it myself", "Show me how"]).map((label, i) => (
              <Key key={label} slant={!i} wide tone={i ? "gem" : "ember"} label={label} onPress={() => start(label === "Show me how" ? "lesson" : "quiz", picked.id)} />
            ))}
          </Animated.View>
        )}
      </Sheet>
    </View>
  );
}
