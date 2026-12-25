import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { Easing, FadeInDown, ReduceMotion, SlideInUp, ZoomIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { partItem } from "@/lib/closet";
import { countWord, ofWords } from "@/lib/quiz-run";
import { blockBeats, blockWords, roundBeats, type Beat, type Block } from "@/lib/results";
import { useBeats } from "@/lib/use-beats";
import { lookAt, play, useHim } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { ART, FOUND, SHOW } from "./art";
import { ItemArt } from "./item-art";
import { Key, Says } from "./kit";
import { C, F, SHADOW, useScreen } from "./theme";

/** A number that runs up to where it is, with a tick for each one. */
function Climb({ from, to, run, now, size }: { from: number; to: number; run: boolean; now: boolean; size: number }) {
  const [at, setAt] = useState(from);
  useEffect(() => {
    if (!run || at >= to) return;
    if (now) { setAt(to); return; }
    const timer = setTimeout(() => { setAt(at + 1); play("count", at + 1 - from); }, Math.min(120, 600 / Math.max(1, to - from)));
    return () => clearTimeout(timer);
  }, [run, now, at, to, from]);
  return <Text style={{ fontFamily: F.big, fontSize: size * 0.72, lineHeight: size, color: C.gold, fontVariant: ["tabular-nums"], textAlign: "center" }}>{at}</Text>;
}

function artOf(block: Block, size: number, shown: boolean, now: boolean): ReactNode {
  const picture = (source: number) => <Image source={source} style={{ width: size, height: size }} contentFit="contain" />;
  switch (block.kind) {
    case "alone": return <Climb from={block.from} to={block.to} run={shown} now={now} size={size} />;
    case "beaten": return picture(ART.boomerang);
    case "back": return picture(ART.firefly);
    case "find": return picture(FOUND[block.id]);
    case "closet": return <ItemArt item={partItem(block.part)} size={size} />;
    case "next": return (
      <View style={{ width: size, height: size }}>
        <ItemArt item={block.item} size={size} faint={block.item.finish !== "glow"} />
        {block.half && <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: size / 2, overflow: "hidden" }}><View style={{ position: "absolute", left: 0, bottom: 0 }}><ItemArt item={block.item} size={size} /></View></View>}
      </View>
    );
    default: return <ItemArt item={block.item} size={size} />;
  }
}

const TILES: Partial<Record<Block["kind"], { colors: [string, string]; lip: string; name: string; note: string }>> = {
  gem: { colors: ["#ffe08a", C.gold], lip: C.goldLip, name: C.ink, note: "#56310a" },
  find: { colors: ["#fffdf6", C.cream2], lip: C.stoneLip, name: C.ink, note: "#56310a" },
  closet: { colors: ["#1b8582", "#0a4f58"], lip: "#06323b", name: "#fff", note: "#d8fbf4" }
};
const PLAIN = { colors: ["rgba(31,17,71,0.78)", "rgba(31,17,71,0.78)"] as [string, string], lip: "transparent", name: C.cream, note: "#e6d6f8" };
const big = (kind: Block["kind"]) => kind === "gem" || kind === "find";

const SHARDS = Array.from({ length: 26 }, (_, i) => { const turn = (i * 137.5) % 360, far = 0.55 + ((i * 7) % 10) / 18; return { x: Math.cos(turn) * far * 190, up: -(80 + ((i * 13) % 26) * 5), spin: (i % 2 ? 1 : -1) * (300 + ((i * 53) % 420)), late: (i * 11) % 160, color: [C.gem, C.gold, C.ember, C.cream, "#ff5fa2"][i % 5]! }; });
function Shard({ x, up, spin, late, color }: (typeof SHARDS)[number]) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withDelay(late, withTiming(1, { duration: 1300, easing: Easing.linear })); }, [late, t]);
  const style = useAnimatedStyle(() => ({ opacity: t.value <= 0 ? 0 : 1 - Math.max(0, t.value - 0.5) * 2, transform: [{ translateX: x * t.value }, { translateY: up * 4 * t.value * (1 - t.value) + 210 * t.value * t.value }, { rotate: `${spin * t.value}deg` }] }));
  return <Animated.View style={[{ position: "absolute" }, style]}><Svg width={12} height={16} viewBox="0 0 12 16"><Path d="M6 0 12 5.4 7.4 16 0 9.3z" fill={color} /></Svg></Animated.View>;
}
const Shards = () => <View pointerEvents="none" style={{ position: "absolute", left: "50%", top: "30%", zIndex: 3 }}>{SHARDS.map((shard, i) => <Shard key={i} {...shard} />)}</View>;

/** Light behind him, once the score is in. */
function Rays({ size, bright }: { size: number; bright: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withRepeat(withTiming(1, { duration: 70_000, easing: Easing.linear }), -1); }, [t]);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.value * 360}deg` }] }));
  return <Animated.View entering={ZoomIn.duration(600)} pointerEvents="none" style={{ position: "absolute", left: -size / 2, top: -size / 2, width: size, height: size, opacity: bright ? 1 : 0.45 }}><Animated.View style={turn}><Image source={SHOW.rays} style={{ width: size, height: size }} /></Animated.View></Animated.View>;
}

/**
 * The end of a round, one thing at a time: the plate lands, the banner drops, the right answers are counted up,
 * and then what they won arrives block by block. One tap anywhere shows it all at once.
 */
export function Results({ title, right, total, together = false, won, line, children }: {
  title: string; right: number; total: number; /** A lesson: it was done with him, so there is nothing to count. */ together?: boolean;
  /** Undefined while the server is still being asked what the round proved. */ won: Block[] | undefined; line: string; /** The keys. */ children: ReactNode;
}) {
  const { width, height, safe, wide, roomy, short } = useScreen(), words = useHim((him) => him.words), [skipped, setSkipped] = useState(false), [news, setNews] = useState<"setDone" | "achievement" | null>(null), tiles = useRef<(View | null)[]>([]);
  const round = useMemo(() => roundBeats(right), [right]), cheer = () => setNews((was) => was ?? "setDone");
  const first = useBeats(round, skipped, (beat) => {
    play(beat.name === "count" ? "tick" : beat.name === "score" ? "stamp" : beat.name === "plate" ? "plate" : "cloth", beat.name === "count" ? beat.index : 0);
    if (beat.name === "score") cheer();
  });
  const second = useMemo(() => first >= round.length && won ? blockBeats(won) : null, [first, round, won]);
  const later = useBeats(second, skipped, (beat) => {
    if (beat.name !== "block") return;
    const { kind } = won![beat.index]!;
    play(big(kind) ? kind as "gem" | "find" : "pop", big(kind) ? 0 : beat.index);
    if (big(kind)) setNews("achievement");
    tiles.current[beat.index]?.measureInWindow((x, y, w, h) => lookAt(x + w / 2, y + h / 2));
  });
  const came = (name: Beat["name"], index = 0) => {
    const at = (list: Beat[] | null) => (list?.findIndex((beat) => beat.name === name && beat.index === index) ?? -1) + 1 || Infinity;
    return at(round) <= first || at(second) <= later;
  };
  const done = came("keys"), gem = won?.some((block, i) => block.kind === "gem" && came("block", i)) ?? false, still = skipped ? undefined : true;
  const skip = () => { if (done || skipped) return; setSkipped(true); cheer(); play("won"); };
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => { if (reduced) { setSkipped(true); play("won"); } }); AccessibilityInfo.announceForAccessibility(`${title.replace(/[.!?]+$/, "")}. ${together ? "Done together" : ofWords(right, total)}.`); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once

  const plate = Math.min(roomy ? 560 : 430, width * (wide ? 0.46 : 0.94), height * (wide ? 0.62 : 0.45)), him = Math.max(short ? 120 : 150, Math.min(290, height * (wide ? 0.27 : 0.22))), art = Math.max(44, Math.min(74, height * 0.062)), bubble = Math.min(roomy ? 230 : 180, width * 0.36);
  const landing = SlideInUp.duration(420).easing(Easing.out(Easing.back(1.3))).reduceMotion(ReduceMotion.System);
  return (
    <Pressable accessible={false} onPress={skip} style={{ flex: 1 }}>
      <ScrollView scrollEnabled={done} contentContainerStyle={{ flexGrow: 1, flexDirection: wide ? "row" : "column", alignItems: "center", justifyContent: "center", paddingTop: safe.top + 8, paddingBottom: safe.bottom + 14, paddingHorizontal: 12, gap: wide ? 40 : short ? 10 : 16 }}>
        <View style={{ alignItems: "center" }}>
        <View style={{ alignItems: "center", height: him, marginBottom: -plate * 0.12 }}>
          <View style={{ position: "absolute", left: "50%", top: him / 2 }}>{came("score") && <Rays size={Math.max(width, height) * 0.95} bright={gem} />}</View>
          <Studigo pose="celebrate" width={him * 1.7} height={him * 1.18} framing="cheer" news={news} style={{ marginTop: -him * 0.18 }} />
          {came("score") && <Animated.View entering={still && ZoomIn.springify().damping(12)} style={{ position: "absolute", left: Math.min(him * 1.19, him * 0.85 + (wide ? width * 0.24 : width / 2) - 24 - bubble), top: him * 0.06, width: bubble }}><Says tail="none" style={{ paddingHorizontal: 12, paddingVertical: 8 }}>{words ?? line}</Says></Animated.View>}
        </View>

        <View style={{ width: plate, alignItems: "center" }}>
          <View style={{ zIndex: 2, width: plate, height: plate * 0.365 }}>
            {came("plate") && (
              <Animated.View entering={still && landing} style={{ width: "100%", height: "100%" }}>
                <Image source={SHOW.plate} style={{ width: "100%", height: "100%" }} contentFit="contain" />
                <View style={{ position: "absolute", left: "14%", right: "14%", top: "39%", bottom: "19%", alignItems: "center", justifyContent: "center" }}>
                  <Text adjustsFontSizeToFit numberOfLines={2} minimumFontScale={0.6} maxFontSizeMultiplier={1.2} style={{ fontFamily: F.big, fontSize: plate * (title.length > 24 ? 0.05 : 0.064), lineHeight: plate * (title.length > 24 ? 0.055 : 0.07), letterSpacing: -0.4, color: C.cream, textAlign: "center", textShadowColor: "rgba(24,8,54,0.7)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 0.1 }}>{title}</Text>
                </View>
              </Animated.View>
            )}
            {came("plate") && !skipped && <Shards />}
            {gem && !skipped && <Shards key="gem" />}
          </View>
          <View style={{ width: plate * 0.66, height: plate * 0.42, marginTop: -plate * 0.09 }}>
            {came("cloth") && (
              <Animated.View entering={still && FadeInDown.duration(320)} style={{ flex: 1 }}>
                <Svg width="100%" height="100%" viewBox="0 0 100 64" preserveAspectRatio="none" style={{ position: "absolute" }}><Path d="M0 0h100v52L50 64 0 52z" fill={C.gold} /><Path d="M1.8 0h96.4v50.4L50 61.6 1.8 50.4z" fill="#43155a" /></Svg>
                <View style={{ flex: 1, paddingTop: plate * 0.085, paddingBottom: plate * 0.05, alignItems: "center", justifyContent: "center" }}>
                  <Animated.View key={came("score") ? "in" : "counting"} entering={still && came("score") ? ZoomIn.duration(260) : undefined} style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
                    {right > 0 || !came("score") ? <>
                      <Text maxFontSizeMultiplier={1} style={{ fontFamily: F.big, fontSize: plate * 0.23, lineHeight: plate * 0.25, letterSpacing: -2, color: C.cream, textShadowColor: "#1d0935", textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 0.1 }}>{came("score") ? right : round.slice(0, first).filter((beat) => beat.name === "count").length}</Text>
                      <Text maxFontSizeMultiplier={1} style={{ fontFamily: F.big, fontSize: plate * 0.1, color: C.gold, textShadowColor: "#1d0935", textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 0.1 }}>of {total}</Text>
                    </> : <Text maxFontSizeMultiplier={1.1} style={{ fontFamily: F.big, fontSize: plate * 0.085, lineHeight: plate * 0.095, color: C.cream, textAlign: "center" }}>{together ? "Done together" : `Tried all ${countWord(total)}`}</Text>}
                  </Animated.View>
                </View>
              </Animated.View>
            )}
          </View>
        </View>
        </View>

        <View style={{ alignItems: "center", gap: short ? 10 : 16 }}>
        <View accessibilityLabel="What you won" style={{ width: Math.min(plate * (wide ? 0.95 : 1.16), width - 24), minHeight: won ? 0 : art * 2 + 52, flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {won?.map((block, i) => {
            const shown = came("block", i), { name, note } = blockWords(block), tile = TILES[block.kind] ?? PLAIN, alone = won.length % 2 === 1 && i === won.length - 1;
            return (
              <View key={i} ref={(node) => { tiles.current[i] = node; }} collapsable={false} style={{ flexGrow: 1, flexBasis: alone ? "100%" : "45%", minHeight: art + 24 }}>
                {shown && (
                  <Animated.View accessible accessibilityLabel={`${name}. ${note}${block.kind === "alone" ? `: ${block.to}` : ""}`} entering={still && (big(block.kind) ? landing : ZoomIn.springify().damping(13))} style={{ flex: 1, borderRadius: 18, backgroundColor: tile.lip, paddingBottom: tile === PLAIN ? 0 : 5, boxShadow: tile === PLAIN ? undefined : SHADOW }}>
                    <LinearGradient colors={tile.colors} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 18, opacity: block.kind === "next" ? 0.92 : 1 }}>
                      <View style={{ width: art, height: art, alignItems: "center", justifyContent: "center" }}>{artOf(block, art, shown, skipped)}</View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: F.big, fontSize: roomy ? 20 : 17, lineHeight: roomy ? 23 : 19, color: tile.name }}>{name}</Text>
                        <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={{ fontFamily: F.firm, fontSize: 15, lineHeight: 18, color: tile.note }}>{note}</Text>
                      </View>
                    </LinearGradient>
                  </Animated.View>
                )}
              </View>
            );
          })}
        </View>

        <View style={{ minHeight: 158, alignSelf: "stretch", alignItems: "center", gap: 14 }}>
          {done && <Animated.View entering={still && FadeInDown.duration(240)} style={{ alignSelf: "stretch", alignItems: "center", gap: 14 }}>
            {children}
          </Animated.View>}
        </View>
        </View>
      </ScrollView>
    </Pressable>
  );
}
