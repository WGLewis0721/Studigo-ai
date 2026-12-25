import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { BounceInUp, ZoomIn } from "react-native-reanimated";
import { FIND_IDS, type FindId } from "@studigo/learning";
import { FINDS, wallLine } from "@/lib/finds";
import { useHome } from "~/lib/facts";
import { useFreshFinds } from "~/lib/seen";
import { lookAt, play, useHim } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { ALCOVE, FOUND } from "~/ui/art";
import { Plate, Round, Says, Sky, SoundKey } from "~/ui/kit";
import { C, F, useScreen } from "~/ui/theme";
import { Waiting } from "~/ui/waiting";

/** His wall. Eight alcoves: lit when something has turned up, dark with a clue when it has not. */
export default function Finds() {
  const { data, fresh, failed, reload } = useHome();
  return data?.finds ? <Wall found={data.finds.map((find) => find.id)} /> : <Waiting failed={failed || fresh} onRetry={() => void reload()} />;
}

function Wall({ found }: { found: FindId[] }) {
  const { width, height, safe, wide, roomy, short, grow } = useScreen(), router = useRouter(), words = useHim((him) => him.words), fresh = useFreshFinds(found, true);
  const [picked, setPicked] = useState<FindId | null>(null), stones = useRef<(View | null)[]>([]), info = picked && FINDS[picked];
  useEffect(() => { if (fresh.length) play("find"); }, [fresh.length]);

  const across = wide || roomy ? 4 : 2, down = 8 / across, host = wide ? 0.27 : 1, him = roomy ? 230 : short ? 104 : 130, gap = roomy ? 18 : 10;
  const roomX = (wide ? width * (1 - host) : Math.min(width, roomy ? 980 : 440)) - 32 - gap * (across - 1), roomY = height - safe.top - safe.bottom - 76 - (wide ? 0 : him + 16) - gap * (down - 1);
  // the stone keeps its shape and takes whichever of the two sides runs out first
  const stone = Math.floor(Math.min(roomX / across, (roomY / down) * 0.905, 250));

  return (
    <View style={{ flex: 1 }}>
      <Sky />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 14, paddingTop: safe.top + 10 }}>
        <Round icon="back" label="Back to your island" sound="next" onPress={() => router.dismissTo("/")} /><Plate size={18}>Your finds</Plate><SoundKey />
      </View>
      <View style={{ flex: 1, flexDirection: wide ? "row" : "column", alignItems: "center", paddingBottom: safe.bottom + 8 }}>
        <View style={{ width: wide ? width * host : "100%", flexDirection: wide ? "column-reverse" : "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 14 }}>
          <Studigo pose={found.length ? "celebrate" : "center"} width={him * 1.1} height={him} news={fresh.length ? "achievement" : null} />
          <Says tail="none" most={wide ? 240 : 250} style={{ flexShrink: 1 }}>{info && picked ? found.includes(picked) ? info.says : info.clue : words ?? wallLine(found.length, fresh.length)}</Says>
        </View>
        <View accessibilityLabel="The wall" style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignContent: "center", justifyContent: "center", gap, width: stone * across + gap * (across - 1) + 2 }}>
          {FIND_IDS.map((id, i) => {
            const has = found.includes(id), on = picked === id, late = Math.max(0, fresh.indexOf(id)) * 260 + 300;
            return (
              <Pressable key={id} ref={(node) => { stones.current[i] = node; }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={has ? FINDS[id].name : `Dark alcove ${i + 1}. Get a clue`}
                onPress={() => { play(has ? "pop" : "tap", has ? i : 0); setPicked(id); stones.current[i]?.measureInWindow((x, y, w, h) => lookAt(x + w / 2, y + h / 2)); }}
                style={({ pressed }) => ({ width: stone, height: stone / 0.905, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                <Image source={ALCOVE} style={{ position: "absolute", width: "100%", height: "100%" }} contentFit="contain" />
                {!has && <Image source={ALCOVE} tintColor={C.night} style={{ position: "absolute", width: "100%", height: "100%", opacity: on ? 0.36 : 0.55 }} contentFit="contain" />}
                {on && <View style={{ position: "absolute", left: "8%", right: "8%", top: "5%", bottom: "5%", borderRadius: stone * 0.2, borderWidth: 3, borderColor: "rgba(255,224,138,0.95)" }} />}
                {has ? (
                  <Animated.View key={on ? "up" : "still"} entering={on ? ZoomIn.springify().damping(9) : fresh.includes(id) ? BounceInUp.delay(late).duration(620) : undefined} style={{ position: "absolute", left: "22%", right: "22%", bottom: "14.5%", aspectRatio: 1 }}>
                    <Image source={FOUND[id]} style={{ width: "100%", height: "100%" }} contentFit="contain" contentPosition="bottom" />
                  </Animated.View>
                ) : <Text style={{ position: "absolute", left: 0, right: 0, top: "28%", fontFamily: F.big, fontSize: stone * 0.27, color: "rgba(255,224,138,0.85)", textAlign: "center" }}>?</Text>}
                {has && <View style={{ position: "absolute", left: -8, right: -8, bottom: -4 }}><Plate size={15 / (roomy ? grow : 1)} lines={1}>{FINDS[id].name}</Plate></View>}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
