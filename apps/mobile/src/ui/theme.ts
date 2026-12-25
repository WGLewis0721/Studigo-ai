import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** "The Sky Isles", from docs/DESIGN_SYSTEM.md. The same values as the website's play.css. */
export const C = {
  night: "#1f1147", dusk: "#4a2c80", plum: "#34195c", ink: "#2a1348", soft: "#6b4f94", cream: "#fff6e3", cream2: "#fbe8c6",
  stone: "#eccfa0", stoneLip: "#a8713f", ember: "#ff8b3a", emberLip: "#b84a12", gold: "#ffc83d", goldLip: "#b87708", gem: "#19cdb6", gemLip: "#07796d", clay: "#c8512a"
} as const;
export const F = { big: "BricolageGrotesque_800ExtraBold", name: "BricolageGrotesque_700Bold", read: "Figtree_500Medium", firm: "Figtree_700Bold" } as const;
export const SHADOW = "0px 14px 22px -8px rgba(24, 8, 54, 0.6)";

/** Sizes that every screen asks about. `wide` is an iPad or a phone on its side. */
export function useScreen() {
  const { width, height } = useWindowDimensions(), safe = useSafeAreaInsets(), wide = width >= height;
  return { width, height, safe, wide, roomy: Math.min(width, height) >= 700, short: height < 700 };
}
