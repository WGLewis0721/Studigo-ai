import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import type { AboutMe, FindId, Recall } from "@studigo/learning";
import type { ClassMapFacts } from "@/lib/class-store";
import type { ClosetCounts } from "@/lib/closet";
import type { Island } from "@/lib/home-store";
import type { Proof } from "@/lib/results";
import type { StudyDocument, Topic } from "@/lib/rooms";

export type HomeFacts = { island: Island | null; finds: { id: FindId; at: string }[] | null; closet: ClosetCounts | null; worn: string | null };
export type ClassFacts = ClassMapFacts & { documents: StudyDocument[]; topics: Topic[]; proof: Proof | null; /** For asking him things. */ ask: { topic: string | null; ready: boolean; about: AboutMe | null; recall: Recall | null } };

/** Until `fresh`, `data` is the copy from last time. `failed` means the server could not be reached just now. */
export type Facts<T> = { data: T | null; fresh: boolean; failed: boolean; reload: () => Promise<T | null> };

const KEEP = "facts:";
export const forget = async () => { const keys = await AsyncStorage.getAllKeys(); await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(KEEP))); };

/** What the server knows, asked for again each time the screen is looked at. The server owns it: the copy on the phone is only for looking at. */
export function useFacts<T>(path: string): Facts<T> {
  const [data, setData] = useState<T | null>(null), [fresh, setFresh] = useState(false), [failed, setFailed] = useState(false), came = useRef(false);
  const reload = useCallback(async () => {
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error(String(response.status));
      const next = await response.json() as T;
      came.current = true; setData(next); setFresh(true); setFailed(false);
      void AsyncStorage.setItem(KEEP + path, JSON.stringify(next)).catch(() => undefined);
      return next;
    } catch {
      setFailed(true);
      return null;
    }
  }, [path]);
  useFocusEffect(useCallback(() => {
    let gone = false;
    if (!came.current) void AsyncStorage.getItem(KEEP + path).then((kept) => { if (kept && !gone && !came.current) setData(JSON.parse(kept) as T); }).catch(() => undefined);
    void reload();
    return () => { gone = true; };
  }, [path, reload]));
  return { data, fresh, failed, reload };
}
export const useHome = () => useFacts<HomeFacts>("/api/v1/home");
export const useClass = (roomId: string) => useFacts<ClassFacts>(`/api/v1/rooms/${roomId}`);
