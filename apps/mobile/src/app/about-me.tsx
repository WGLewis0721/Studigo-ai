import { useRouter } from "expo-router";
import { useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { LIKES, LONGEST_NAME, MOST_LIKES, recallLines, type AboutMe } from "@studigo/learning";
import { useAboutMeEditor } from "@/components/memory/use-about-me";
import type { RememberedRoom } from "@/lib/companion-memory";
import { useFacts } from "~/lib/facts";
import { tell, useHim } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { Body, Key, Round, Says, Sky, SoundKey, Tablet, Title } from "~/ui/kit";
import { Sheet } from "~/ui/sheet";
import { C, F, useScreen } from "~/ui/theme";
import { useTyping } from "~/ui/typing";
import { Waiting } from "~/ui/waiting";

type Remembered = { about: AboutMe; rooms: RememberedRoom[] };

/** Everything Studigo remembers. A name, three things they like, and what they did together. */
export default function AboutMeScreen() {
  const { data, fresh, failed, reload } = useFacts<Remembered>("/api/v1/about-me");
  return data && fresh ? <Editor {...data} /> : <Waiting failed={failed} onRetry={() => void reload()} />;
}

function Editor({ about: saved, rooms }: Remembered) {
  const { safe, wide, roomy, short, grow } = useScreen(), typing = useTyping(), router = useRouter(), words = useHim((him) => him.words), [asking, setAsking] = useState(false);
  const { about, typed, says, nameProblem, full, anything, type, saveName, pick, forget } = useAboutMeEditor(saved, () => tell({ name: "smile" }));
  const did = rooms.filter((room) => room.unread || room.recall), changed = Boolean(typed.trim() || about.name) && typed.trim() !== (about.name ?? "");
  const save = () => { Keyboard.dismiss(); saveName(); };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Sky dim={0.45} />
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: safe.top + 10 }}><Round icon="back" label="Back to your island" sound="next" onPress={() => router.dismissTo("/")} /><SoundKey /></View>
      <View style={{ flex: 1, flexDirection: wide ? "row" : "column", alignItems: "center", justifyContent: "center", gap: wide ? 30 : 6, paddingHorizontal: 14 }}>
        {!(typing && !roomy) && (
          <View style={{ flexDirection: wide ? "column-reverse" : "row", alignItems: "center", gap: 8 }}>
            <Studigo pose="wave" width={roomy ? 260 : short ? 120 : 150} height={roomy ? 220 : short ? 96 : 124} />
            <Says tail="none" most={wide ? 280 : 210} style={{ flexShrink: 1 }}>{words ?? says}</Says>
          </View>
        )}
        <Tablet style={{ flexShrink: 1, width: "100%", maxWidth: 520 * grow, maxHeight: "100%", marginBottom: safe.bottom + 10, padding: 0, overflow: "hidden" }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 18, padding: 20 }}>
            <Title>About me</Title>
            <View style={{ gap: 8 }}>
              <Title size={19}>What should I call you?</Title>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <TextInput accessibilityLabel="What should I call you?" value={typed} onChangeText={type} maxLength={LONGEST_NAME} autoCorrect={false} autoCapitalize="words" returnKeyType="done" onSubmitEditing={save}
                  style={{ flex: 1, minWidth: 0, minHeight: 56 * grow, paddingHorizontal: 16, borderRadius: 16, borderWidth: 3, borderColor: nameProblem ? C.emberLip : C.stoneLip, backgroundColor: "#fffdf6", fontFamily: F.name, fontSize: 20 * grow, color: C.ink }} />
                {changed && <Key size="small" tone="gem" label="Save" onPress={save} />}
              </View>
              {nameProblem && <Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16, color: "#8c2f0b" }}>Just letters, please. No numbers or links.</Text>}
            </View>
            <View style={{ gap: 10 }}>
              <Title size={19}>{full ? `That's ${MOST_LIKES}. Tap one to swap.` : `Pick up to ${MOST_LIKES} things you love.`}</Title>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, rowGap: 12 }}>
                {LIKES.map(({ id, word }) => { const on = about.likes.includes(id); return <Key key={id} size="small" tone={on ? "gem" : "stone"} sound="pick" disabled={full && !on} label={word} spoken={on ? `${word}. Picked` : word} onPress={() => pick(id, !on)} style={{ flexGrow: 1, flexBasis: "45%" }} />; })}
              </View>
            </View>
            {did.length > 0 && (
              <View style={{ gap: 8 }}>
                <Title size={19}>What I remember</Title>
                {did.map((room) => <View key={room.id} style={{ padding: 12, borderRadius: 14, borderWidth: 2, borderColor: "rgba(74,44,128,0.22)", backgroundColor: "#fff" }}><Text style={{ fontFamily: F.big, fontSize: 17 * grow, color: C.ink }}>{room.title}</Text><Body size={16}>{room.unread ? "I can't read this one right now." : recallLines(room.recall!, new Date()).happened}</Body></View>)}
              </View>
            )}
            <Body size={16}>That's everything I keep. Your name never goes to the AI. The things you love do, so it can make up better examples.</Body>
            {anything && <Key size="small" tone="stone" label="Forget what I told you" onPress={() => setAsking(true)} />}
          </ScrollView>
        </Tablet>
      </View>
      <Sheet open={asking} onClose={() => setAsking(false)} label="Forget what I told you">
        <Title>Wipe your name and your picks?</Title>
        <Key wide tone="stone" label="Keep it" onPress={() => setAsking(false)} />
        <Key size="small" tone="gold" label="Yes, forget it" onPress={() => { setAsking(false); forget(); }} />
      </Sheet>
    </KeyboardAvoidingView>
  );
}
