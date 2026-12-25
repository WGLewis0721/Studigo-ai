import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, View, type StyleProp, type ViewStyle } from "react-native";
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
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setCalm);
    const watching = AccessibilityInfo.addEventListener("reduceMotionChanged", setCalm);
    return () => watching.remove();
  }, []);
  const onLive = useCallback(async (now: boolean) => change({ live: now }), []);
  const onWords = useCallback(async (words: string) => {
    clearTimeout(hush.current);
    change({ words });
    hush.current = setTimeout(() => change({ words: null }), 2600);
  }, []);
  return (
    <View pointerEvents={place?.touch && live ? "auto" : "none"} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", left: at?.x ?? 0, top: at?.y ?? 0, width: at?.w ?? 200, height: at?.h ?? 200, opacity: place && live ? 1 : 0 }}>
      <StudigoLive {...{ place, worn, thinking, working, sound, news, look, heard, reading, spoken, calm, onLive, onWords }}
        dom={{ style: { flex: 1, backgroundColor: "transparent" }, scrollEnabled: false, bounces: false, contentInsetAdjustmentBehavior: "never", mediaPlaybackRequiresUserAction: false }} />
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
  const measure = useCallback(() => box.current?.measureInWindow((x, y, w, h) => { if (w > 0) stand({ id, x, y, w, h, framing, touch }); }), [id, framing, touch]);
  useFocusEffect(useCallback(() => { setLooking(true); return () => { setLooking(false); leave(id); }; }, [id]));
  useEffect(() => { if (looking) measure(); }, [looking, measure, width, height]);
  useEffect(() => { if (looking) change({ thinking, working }); }, [looking, thinking, working]);
  useEffect(() => { if (looking && news) tell(news === "achievement" ? { name: news, id: "gem", tier: "small" } : { name: news }); }, [looking, news]);
  useEffect(() => {
    if (!looking || !live || company === null) return;
    const timers = STALLS.map((ms, i) => setTimeout(() => tell({ name: "stall", level: i === 0 ? 1 : 2 }), ms));
    return () => timers.forEach(clearTimeout);
  }, [looking, live, company]);
  return (
    <View ref={box} collapsable={false} onLayout={() => { if (looking) measure(); }} style={[{ width, height, justifyContent: "flex-end", alignItems: "center" }, style]} accessible accessibilityRole="image" accessibilityLabel="Studigo">
      {!(live && looking) && <Image source={POSES[pose]} style={{ width: "100%", height: "92%" }} contentFit="contain" contentPosition="bottom" transition={0} />}
    </View>
  );
}
