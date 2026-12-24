"use client";

import { createContext, useContext, type ReactNode } from "react";

const InTheGame = createContext(false);

/** The game with the 3D character on: he is alive on every screen, and talks. STUDIGO_COMPANION_3D decides. */
export function LiveStudigo({ children }: { children: ReactNode }) {
  return <InTheGame.Provider value>{children}</InTheGame.Provider>;
}
export const useLiveStudigo = () => useContext(InTheGame);
