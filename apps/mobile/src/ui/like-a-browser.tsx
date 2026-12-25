import type { ReactNode } from "react";
import { experimental_LayoutConformance as LayoutConformance } from "react-native";

/** Out of the box an iPhone stretches a part that may grow to all the height there is, which a browser never does. This turns that off, so a screen checked as a web page fits the same way in the app. */
export const LikeABrowser = ({ children }: { children: ReactNode }) => <LayoutConformance mode="strict">{children}</LayoutConformance>;
