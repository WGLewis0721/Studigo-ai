import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { SoundName } from "@/lib/play-sound";
import { play, setSound, useHim } from "~/studigo/him";
import { ART } from "./art";
import { C, F, SHADOW, useScreen } from "./theme";

const fill = StyleSheet.absoluteFill;
const TONES = { ember: [C.ember, C.emberLip], gem: [C.gem, C.gemLip], gold: [C.gold, C.goldLip], stone: [C.stone, C.stoneLip], off: ["#cdbfd6", "#9685a6"] } as const;
const SIZES = { big: { high: 80, deep: 10, text: 30, side: 34 }, plain: { high: 60, deep: 7, text: 20, side: 26 }, small: { high: 48, deep: 5, text: 17, side: 18 } } as const;

/** The one kind of button. `slant` is for the single most important key on a screen. */
export function Key({ label, note, spoken, tone = "ember", size = "plain", slant = false, wide = false, sound = "tap", disabled = false, onPress, style }: {
  label: string; note?: string; /** What a screen reader says, when the label is not enough. */ spoken?: string;
  tone?: Exclude<keyof typeof TONES, "off">; size?: keyof typeof SIZES; slant?: boolean; wide?: boolean; sound?: SoundName; disabled?: boolean; onPress: () => void; style?: StyleProp<ViewStyle>;
}) {
  const [face, lip] = TONES[disabled ? "off" : tone], { grow } = useScreen(), { deep, side, ...kind } = SIZES[size], high = kind.high * grow, text = kind.text * grow, lean = slant ? [{ skewX: "-9deg" }] : [];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken ?? [label, note].filter(Boolean).join(". ")} accessibilityState={{ disabled }} disabled={disabled} onPress={() => { play(sound); onPress(); }}
      style={[{ minHeight: high, marginBottom: deep, justifyContent: "center", alignSelf: wide ? "stretch" : "center" }, style]}>
      {({ pressed }) => {
        const down = pressed ? deep - 2 : 0;
        return (
          <>
            <View style={[fill, { top: deep, bottom: -deep, borderRadius: 18, backgroundColor: lip, transform: lean, boxShadow: SHADOW }]} />
            <View style={[fill, { borderRadius: 18, overflow: "hidden", backgroundColor: face, transform: [{ translateY: down }, ...lean] }]}>
              <LinearGradient colors={["rgba(255,255,255,0.5)", "rgba(255,255,255,0.08)", "rgba(255,255,255,0)"]} locations={[0, 0.46, 0.47]} style={fill} />
              <View style={{ height: 2, backgroundColor: "rgba(255,255,255,0.7)" }} />
            </View>
            <View style={{ minHeight: high, justifyContent: "center", alignItems: "center", paddingHorizontal: side, paddingVertical: 6, transform: [{ translateY: down }] }}>
              <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: F.big, fontSize: text, lineHeight: text * 1.12, letterSpacing: -0.3, color: disabled ? "#57456d" : C.ink, textAlign: "center" }}>{label}</Text>
              {note ? <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={{ fontFamily: F.firm, fontSize: 15 * grow, lineHeight: 19 * grow, color: C.ink, textAlign: "center" }}>{note}</Text> : null}
            </View>
          </>
        );
      }}
    </Pressable>
  );
}

const ICONS = {
  back: "M14.5 6 8.5 12l6 6", close: "M6 6l12 12M18 6 6 18", talk: "M4 5.5h16v10H10l-4.5 3.5v-3.5H4z",
  bag: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
  people: "M8.6 10.8a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8M2.8 20c0-4 2.4-6.4 5.8-6.4 1.7 0 3.1.6 4.1 1.6M17 14.9a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6M13.4 20c.2-2.4 1.6-3.8 3.6-3.8s3.4 1.4 3.6 3.8",
  face: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M8.4 14.2c.8 1.4 2.1 2.2 3.6 2.2s2.8-.8 3.6-2.2M9 9.4v.6M15 9.4v.6",
  loud: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11", hush: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5m0-5-5 5"
} as const;
export function Round({ icon, label, onPress, sound = "tap" }: { icon: keyof typeof ICONS; label: string; onPress: () => void; sound?: SoundName }) {
  const { grow } = useScreen(), size = 48 * grow;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={() => { play(sound); onPress(); }}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? C.night : "rgba(31,17,71,0.62)", borderWidth: 2, borderColor: "rgba(255,246,227,0.3)", transform: [{ scale: pressed ? 0.93 : 1 }] })}>
      <Svg width={size / 2} height={size / 2} viewBox="0 0 24 24" fill="none" stroke={C.cream} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d={ICONS[icon]} /></Svg>
    </Pressable>
  );
}
export function SoundKey() {
  const on = useHim((him) => him.sound);
  return <Round icon={on ? "loud" : "hush"} label={on ? "Turn sound off" : "Turn sound on"} onPress={() => { setSound(!on); if (!on) play("pick"); }} />;
}

/** What he says. One short line, read out when it changes. `tail` is where it points: at him. */
export function Says({ children, tail = "down", most = 300, style }: { children: ReactNode; tail?: "up" | "down" | "none"; most?: number; style?: StyleProp<ViewStyle> }) {
  const { grow } = useScreen(), point = tail !== "none" && (
    <Svg width={34} height={20} viewBox="0 0 34 20" style={[{ position: "absolute", left: "50%", marginLeft: -17 }, tail === "down" ? { bottom: -17 } : { top: -17, transform: [{ scaleY: -1 }] }]}>
      <Path d="M2 1.5 14 18 32 1.5" fill={C.cream} stroke={C.plum} strokeWidth={3} strokeLinejoin="round" /><Path d="M5 0h24v3H5z" fill={C.cream} />
    </Svg>
  );
  return (
    <View style={[{ maxWidth: most * grow, paddingHorizontal: 18, paddingTop: 11, paddingBottom: 12, borderRadius: 20, borderWidth: 3, borderColor: C.plum, backgroundColor: C.cream, boxShadow: SHADOW }, style]}>
      <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={{ fontFamily: F.name, fontSize: 17 * grow, lineHeight: 22 * grow, color: C.ink, textAlign: "center" }}>{children}</Text>
      {point}
    </View>
  );
}

/** A name on a plate, under an island or beside a pad. */
export function Plate({ children, note, size = 15, lines = 2, style }: { children: ReactNode; note?: string; size?: number; lines?: number; style?: StyleProp<ViewStyle> }) {
  const { grow } = useScreen();
  return (
    <View style={[{ alignSelf: "center", maxWidth: "100%", paddingHorizontal: 12, paddingTop: 5, paddingBottom: 6, borderRadius: 10, backgroundColor: C.plum, borderWidth: 2, borderColor: "rgba(255,246,227,0.22)", boxShadow: "0px 4px 10px -3px rgba(24,8,54,0.6)" }, style]}>
      <Text maxFontSizeMultiplier={1.3} numberOfLines={lines} style={{ fontFamily: F.name, fontSize: size * grow, lineHeight: size * grow * 1.2, color: C.cream, textAlign: "center" }}>{children}</Text>
      {note ? <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: F.firm, fontSize: 15 * grow, lineHeight: 19 * grow, color: "#e3d3f5", textAlign: "center" }}>{note}</Text> : null}
    </View>
  );
}

/** How far through, in words. Never a bar. */
export const HowFar = ({ now, total }: { now: number; total: number }) => <Text accessibilityLabel={`Question ${now + 1} of ${total}`} style={{ fontFamily: F.big, fontSize: 21, color: C.cream }}>{now + 1} of {total}</Text>;

/** The one surface for reading. */
export const Tablet = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[{ padding: 20, borderRadius: 26, borderWidth: 3, borderColor: C.plum, backgroundColor: C.cream, boxShadow: SHADOW }, style]}>{children}</View>;
/** `size` is what it is on a phone. An iPad's is bigger. */
export function Title({ children, size = 27, color = C.ink, style }: { children: ReactNode; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const { grow } = useScreen();
  return <Text accessibilityRole="header" style={[{ fontFamily: F.big, fontSize: size * grow, lineHeight: size * grow * 1.14, letterSpacing: -0.5, color }, style]}>{children}</Text>;
}
export function Body({ children, size = 17, color = C.ink, firm = false, style }: { children: ReactNode; size?: number; color?: string; firm?: boolean; style?: StyleProp<TextStyle> }) {
  const { grow } = useScreen();
  return <Text style={[{ fontFamily: firm ? F.firm : F.read, fontSize: size * grow, lineHeight: size * grow * 1.46, color }, style]}>{children}</Text>;
}

/** The sky behind a screen, darker at both ends so words on it can be read. */
export function Sky({ dim = 0.6 }: { dim?: number }) {
  return (
    <View style={fill} pointerEvents="none">
      <Image source={ART.sky} style={fill} contentFit="cover" />
      <LinearGradient colors={[`rgba(31,17,71,${dim})`, `rgba(31,17,71,${dim / 2})`, `rgba(31,17,71,${dim})`]} style={fill} />
    </View>
  );
}
