"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { AboutMe } from "@studigo/learning";

/** What the student told Studigo. Null when he is not remembering anything. */
const AboutMeContext = createContext<AboutMe | null>(null);

export function AboutMeProvider({ about, children }: { about: AboutMe | null; children: ReactNode }) {
  return <AboutMeContext.Provider value={about}>{children}</AboutMeContext.Provider>;
}

export const useAboutMe = () => useContext(AboutMeContext);
