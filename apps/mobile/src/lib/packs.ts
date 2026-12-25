import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { File, Paths } from "expo-file-system";
import { Platform, Share } from "react-native";
import type { PlanChoices } from "@/components/grown-ups/plan-choices";
import { isStudyPack } from "@/lib/study-pack";
import { isStoredPack, toStoredPack, type StoredPack } from "@/lib/study-pack-store";

/** Starts like everything else kept for looking at, so signing out takes it away too. */
const PACKS = "facts:packs";
export type { StoredPack };

export async function readPacks(): Promise<StoredPack[]> {
  try {
    const kept = JSON.parse(await AsyncStorage.getItem(PACKS) ?? "[]") as unknown;
    return (Array.isArray(kept) ? kept : []).filter(isStoredPack);
  } catch { return []; }
}
const write = (packs: StoredPack[]) => AsyncStorage.setItem(PACKS, JSON.stringify(packs));

const query = (roomId: string, { days, minutes }: PlanChoices) => new URLSearchParams({ roomId, days: days.join(","), minutes: String(minutes), zone: String(-new Date().getTimezoneOffset()) }).toString();
async function ask(path: string): Promise<Response> {
  const response = await fetch(path);
  if (response.ok) return response;
  const { error } = await response.json().catch(() => ({})) as { error?: unknown };
  throw new Error(typeof error === "string" ? error : "That didn't work. Try again.");
}

/** Keeps one class's study pack on this phone. A class has one, so saving again replaces it. */
export async function keepPack(roomId: string, choices: PlanChoices) {
  const pack = await (await ask(`/api/study-pack?${query(roomId, choices)}&format=json`)).json() as unknown;
  if (!isStudyPack(pack)) throw new Error("This pack came back in a form this phone can't keep.");
  await write([toStoredPack(pack, new Date().toISOString()), ...(await readPacks()).filter((other) => other.roomId !== roomId)]);
}
/** For a class that is gone. */
export const dropPacksOf = async (roomId: string) => write((await readPacks()).filter((pack) => pack.roomId !== roomId));
export const dropPack = async (id: string) => write((await readPacks()).filter((pack) => pack.id !== id));

/** The printed version, handed to the phone's own share sheet, which can print, save or send it. */
export async function sharePack(roomId: string, title: string, choices: PlanChoices) {
  const bytes = new Uint8Array(await (await ask(`/api/study-pack?${query(roomId, choices)}`)).arrayBuffer()), name = `${title.replace(/[^\p{L}\p{N}]+/gu, " ").trim() || "Studigo"} study pack.pdf`;
  if (Platform.OS === "web") {
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })), download: name });
    link.click();
    return;
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(bytes);
  await Share.share({ url: file.uri, title: name });
}

/** Undefined while the phone is looking. */
export function usePacks() {
  const [packs, setPacks] = useState<StoredPack[]>(), reload = useCallback(async () => setPacks(await readPacks()), []);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  return { packs, reload };
}
