import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { useSyncExternalStore } from "react";
import type { AchievementEvent, LearningEvent } from "@studigo/character";
import type { Framing } from "@/components/companion/live";
import { carrySound, type SoundName } from "@/lib/play-sound";

export type Place = { id: number; x: number; y: number; w: number; h: number; framing: Framing; touch: boolean };
/** Something nice that is not an answer, so he is glad and says nothing about how they are doing. */
type Smile = { name: "smile" };
type Asked<T> = (T & { n: number }) | null;
export type Him = {
  /** Where he stands now. Null while no screen has a place for him. */
  place: Place | null;
  /** He has been drawn. Until then a picture stands in. */
  live: boolean;
  worn: string | null; thinking: boolean; working: boolean; sound: boolean;
  news: Asked<{ event: LearningEvent | AchievementEvent | Smile }>; look: Asked<{ x: number; y: number }>; heard: Asked<{ name: SoundName; step: number }>;
  /** Words being read aloud. His mouth follows them. */
  reading: Asked<{ text: string; rate: number }>; /** How far the voice has got, in letters. */ spoken: number;
  /** What he blurts out when he is poked. */
  words: string | null;
};

let him: Him = { place: null, live: false, worn: null, thinking: false, working: false, sound: true, news: null, look: null, heard: null, reading: null, spoken: 0, words: null }, count = 0;
const watching = new Set<() => void>();
export const change = (next: Partial<Him>) => { him = { ...him, ...next }; watching.forEach((tell) => tell()); };
const watch = (tell: () => void) => { watching.add(tell); return () => { watching.delete(tell); }; };
/** There is one Studigo in the app. He walks from screen to screen and keeps his mood. */
export const useHim = <T,>(pick: (him: Him) => T): T => useSyncExternalStore(watch, () => pick(him), () => pick(him));

export const tell = (event: LearningEvent | AchievementEvent | Smile) => change({ news: { n: ++count, event } });
export const readAlong = (text: string, rate: number) => change({ reading: { n: ++count, text, rate }, spoken: 0 });
export const hush = () => change({ reading: null, spoken: 0 });
export const lookAt = (x: number, y: number) => change({ look: { n: ++count, x, y } });
export const newPlace = () => ++count;
export const stand = (place: Place) => change({ place });
/** Only the screen he is on can send him away. */
export const leave = (id: number) => { if (him.place?.id === id) change({ place: null, thinking: false, working: false, words: null }); };

const SOUND = "sound";
void AsyncStorage.getItem(SOUND).then((kept) => { if (kept === "off") change({ sound: false }); }).catch(() => undefined);
export function setSound(on: boolean) { change({ sound: on }); void AsyncStorage.setItem(SOUND, on ? "on" : "off").catch(() => undefined); }

const BUMP: Partial<Record<SoundName, () => Promise<void>>> = {
  right: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), gem: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  find: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), stamp: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), plate: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  pop: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), tick: () => Haptics.selectionAsync(), tap: () => Haptics.selectionAsync(), pick: () => Haptics.selectionAsync()
};
/** The game's sounds, with a small bump in the hand for the ones that matter. */
export function play(name: SoundName, step = 0) {
  void BUMP[name]?.().catch(() => undefined);
  if (him.sound) change({ heard: { n: ++count, name, step } });
}
carrySound(play);
