"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Worn } from "@/lib/closet";

type InTheGame = { worn: Worn | null; wear(item: Worn | null): void };
const Game = createContext<InTheGame | null>(null);

/** The game with the 3D character on: he is alive on every screen, and talks. STUDIGO_COMPANION_3D decides. */
export function LiveStudigo({ worn: saved, children }: { /** What he has on, from the student's account. */ worn: Worn | null; children: ReactNode }) {
  const [worn, wear] = useState(saved);
  return <Game.Provider value={useMemo(() => ({ worn, wear }), [worn])}>{children}</Game.Provider>;
}
export const useLiveStudigo = () => useContext(Game) !== null;
export const useWorn = () => useContext(Game)?.worn ?? null;
/** Changes what he has on everywhere at once. Saving it is the closet's job. */
export const useWear = () => useContext(Game)?.wear ?? null;
