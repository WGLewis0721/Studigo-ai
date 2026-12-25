import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { LearningEvent } from "@studigo/character";
import type { Framing } from "@/components/companion/live";
import { STALLS } from "@/lib/companion-logic";
import { change, leave, newPlace, stand, tell, useHim } from "./him";
import StudigoLive from "./studigo.dom";

const POSES = {
  center: require("../../../web/public/mascot/companion/full/center.webp"),
  celebrate: require("../../../web/public/mascot/companion/full/celebrate.webp"),
  read: require("../../../web/public/mascot/companion/full/read.webp"),
  wave: require("../../../web/public/mascot/companion/full/wave.webp")
};

/** Drawn once, above every screen, and moved to wherever the screen has a place for him. */
export function StudigoHost() {
  const { place, live, worn, thinking, working, sound, news, look, heard, reading, spoken } = useHim((him) => him), [calm, setCalm] = useState(false), kept = useRef(place), hush = useRef<ReturnType<typeof setTimeout>>(undefined);
  if (place) kept.current = place;
  const at = place ?? kept.current;
  // On a phone his window has its own corner to measure from. It is only told where to look, not every step he is moved.
  const seen = useMemo(() => look && at && Platform.OS !== "web" ? { n: look.n, x: look.x - at.x, y: look.y - at.y } : look, [look]); // eslint-disable-line react-hooks/exhaustive-deps -- where he stood when he was told
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setCalm);
    const watching = AccessibilityInfo.addEventListener("reduceMotionChanged", setCalm);
    return () => watching.remove();
  }, []);
  const onLive = useCallback(async (now: boolean) => change({ live: now }), []);
  // The phone may close his window to save memory. The drawing stands in until he is back, and for good if it keeps happening.
  const opened = useRef<number[]>([]), [tooMuch, setTooMuch] = useState(false);
  const onOpen = useCallback(async () => {
    const now = Date.now();
    opened.current = [...opened.current.filter((at) => now - at < 60_000), now];
    change({ live: false });
    if (opened.current.length > 3) setTooMuch(true);
  }, []);
  const onWords = useCallback(async (words: string) => {
    clearTimeout(hush.current);
    change({ words });
    hush.current = setTimeout(() => change({ words: null }), 2600);
  }, []);
  if (tooMuch) return null;
  return (
    <View pointerEvents="box-none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <View pointerEvents={place?.touch && live ? "auto" : "none"} style={{ position: "absolute", left: at?.x ?? 0, top: at?.y ?? 0, width: at?.w ?? 200, height: at?.h ?? 200, opacity: place && live ? 1 : 0 }}>
        <StudigoLive {...{ worn, thinking, working, sound, news, heard, reading, spoken, calm, onLive, onOpen, onWords }} look={seen} shown={Boolean(place)} framing={at?.framing ?? "stage"}
          dom={{ style: { flex: 1, backgroundColor: "transparent" }, scrollEnabled: false, bounces: false, contentInsetAdjustmentBehavior: "never", mediaPlaybackRequiresUserAction: false }} />
      </View>
    </View>
  );
}

/** His place on a screen. A drawing fills it until he is really there, and wherever he can't be. */
export function Studigo({ pose = "center", width, height, framing = "stage", touch = true, thinking = false, working = false, company = null, news = null, style }: {
  pose?: keyof typeof POSES; width: number; height: number; framing?: Framing;
  /** He can be poked and petted. */
  touch?: boolean;
  thinking?: boolean; working?: boolean;
  /** An open question, and what has been done with it so far. If it does not change for a while he comes closer. */
  company?: string | null;
  /** What has just happened. He reacts when it changes. */
  news?: Exclude<LearningEvent["name"], "stall"> | "achievement" | null;
  style?: StyleProp<ViewStyle>;
}) {
  const live = useHim((him) => him.live), box = useRef<View>(null), [id] = useState(newPlace), [looking, setLooking] = useState(false);
  useFocusEffect(useCallback(() => { setLooking(true); return () => { setLooking(false); leave(id); }; }, [id]));
  // A screen can scroll, turn, or make room for the keyboard, and none of those say so to a view inside it.
  useEffect(() => {
    if (!looking) return;
    let next = 0, was = "";
    const follow = () => {
      box.current?.measureInWindow((x, y, w, h) => {
        const now = [x, y, w, h].map(Math.round).join();
        if (w > 0 && now !== was) { was = now; stand({ id, x, y, w, h, framing, touch }); }
      });
      next = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(next);
  }, [looking, id, framing, touch]);
  useEffect(() => { if (looking) change({ thinking, working }); }, [looking, thinking, working]);
  useEffect(() => { if (looking && news) tell(news === "achievement" ? { name: news, id: "gem", tier: "small" } : { name: news }); }, [looking, news]);
  useEffect(() => {
    if (!looking || !live || company === null) return;
    const timers = STALLS.map((ms, i) => setTimeout(() => tell({ name: "stall", level: i === 0 ? 1 : 2 }), ms));
    return () => timers.forEach(clearTimeout);
  }, [looking, live, company]);
  return (
    <View ref={box} collapsable={false} style={[{ width, height, justifyContent: "flex-end", alignItems: "center" }, style]} accessible accessibilityRole="image" accessibilityLabel="Studigo">
      {!(live && looking) && <Image source={POSES[pose]} style={{ width: "100%", height: "92%" }} contentFit="contain" contentPosition="bottom" transition={0} />}
    </View>
  );
}
