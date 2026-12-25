import { View } from "react-native";
import { useRouter } from "expo-router";
import { usePacks } from "~/lib/packs";
import { Studigo } from "~/studigo/studigo";
import { Key, Round, Says, Sky } from "./kit";
import { LINES } from "./lines";
import { useScreen } from "./theme";

/** Shown while a screen's facts are on their way, or when they did not come. Nothing on it moves when they arrive. */
export function Waiting({ failed, line, onRetry, home = false }: { failed: boolean; line?: string; onRetry: () => void; home?: boolean }) {
  const { safe } = useScreen(), router = useRouter(), { packs } = usePacks();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 20 }}>
      <Sky />
      {!home && <View style={{ position: "absolute", left: 14, top: safe.top + 12 }}><Round icon="back" label="Back" sound="next" onPress={() => router.canGoBack() ? router.back() : router.replace("/")} /></View>}
      <Studigo pose={failed ? "read" : "center"} width={240} height={200} thinking={!failed} />
      <Says tail="up">{failed ? LINES.offline : line ?? LINES.opening}</Says>
      {failed && Boolean(packs?.length) && <Key size="big" slant label="Open my study pack" onPress={() => router.push("/pack")} />}
      {failed && <Key label="Try again" tone="gem" onPress={onRetry} />}
    </View>
  );
}
