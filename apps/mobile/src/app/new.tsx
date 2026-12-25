import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { createGestureBook } from "@/lib/ai-operation-client";
import { SAMPLE, SAMPLE_PAGE } from "@/lib/first-run";
import { readMaterial, uploadMaterial } from "@/lib/material-upload";
import { IDEAS, LINES, classFields, ideaAnswer, pickedIdea, plainProblem, sampleFields, type ClassFields } from "@/lib/play-first";
import type { Picked } from "~/lib/session";
import { Studigo } from "~/studigo/studigo";
import { ART } from "~/ui/art";
import { Key, Round, Says, Sky, SoundKey, Tablet, Title } from "~/ui/kit";
import { C, F, useScreen } from "~/ui/theme";
import { useTyping } from "~/ui/typing";

/** False when the page could not be added. The bag shows it, and what to do. */
async function addSamplePage(roomId: string): Promise<boolean> {
  const gestures = createGestureBook(), bytes = new TextEncoder().encode(SAMPLE_PAGE.text), page: Picked = { name: SAMPLE_PAGE.name, type: "text/plain", size: bytes.length, uri: "", bytes };
  try {
    const read = await readMaterial(await uploadMaterial({ roomId, sourceType: "study_guide", file: page as unknown as File, gestures }), gestures);
    return read.status !== "queued";
  } catch { return false; }
}

/** The first minute: meet Studigo, and name a class in one answer. Its bag opens next. */
export default function NewClass() {
  const { first } = useLocalSearchParams<{ first?: string }>(), { width, height, safe, wide, short, roomy, grow } = useScreen(), typing = useTyping(), router = useRouter(), field = useRef<TextInput>(null);
  const [asking, setAsking] = useState(!first), [answer, setAnswer] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), chosen = pickedIdea(answer);

  async function make(fields: ClassFields, sample = false) {
    if (busy) return;
    setBusy(true); setProblem(null);
    const made = await fetch("/api/v1/home", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fields) }).then((response) => response.json() as Promise<{ roomId?: string; error?: string }>).catch((): { roomId?: string; error?: string } => ({}));
    if (!made.roomId) { setBusy(false); setProblem(plainProblem(made.error)); return; }
    const ready = sample && await addSamplePage(made.roomId), params = { roomId: made.roomId };
    // back from a new class goes home, not to the question that made it
    router.dismissTo("/");
    router.push(ready ? { pathname: "/class/[roomId]", params } : { pathname: "/class/[roomId]/bag", params });
  }

  const alert = problem && <Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16, lineHeight: 22, color: asking ? "#8c2f0b" : C.cream, textAlign: "center" }}>{problem}</Text>;

  if (!asking) {
    const art = wide ? { w: Math.max(width, height * 1.5), ratio: 1.5 } : { w: Math.max(width * 1.18, height * 0.46), ratio: 2 / 3 }, tall = short ? 180 : roomy ? Math.min(360, height * 0.3) : 220;
    return (
      <View style={{ flex: 1, backgroundColor: C.night, overflow: "hidden" }}>
        <Image source={wide ? ART.homeWide : ART.homeTall} style={{ position: "absolute", left: (width - art.w) / 2, top: wide ? (height - art.w / art.ratio) / 2 : 0, width: art.w, height: art.w / art.ratio }} contentFit="cover" />
        <LinearGradient colors={["rgba(31,17,71,0)", C.night]} style={{ position: "absolute", left: 0, right: 0, top: "42%", bottom: "14%" }} /><View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "14%", backgroundColor: C.night }} />
        <View style={{ flex: 1, justifyContent: "flex-end", alignItems: "center", gap: 18, paddingHorizontal: 20, paddingBottom: safe.bottom + 18 }}>
          <Says>{busy ? LINES.making : LINES.meet}</Says>
          <Studigo pose="wave" width={tall * 1.3} height={tall} thinking={busy} news="sessionReturn" />
          <Key size="big" slant sound="portal" disabled={busy} label={busy ? "Making your island" : "Show me"} note={`Sample: ${SAMPLE.subject}`} onPress={() => void make(sampleFields(), true)} style={{ width: Math.min(360 * grow, width * 0.86) }} />
          <Key size="small" tone="stone" disabled={busy} label="I have my own stuff" onPress={() => { setProblem(null); setAsking(true); }} />
          {alert}
        </View>
        <View style={{ position: "absolute", right: 14, top: safe.top + 10 }}><SoundKey /></View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Sky dim={0.45} />
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: safe.top + 10 }}>
        <Round icon="back" label="Back" sound="next" onPress={() => first ? setAsking(false) : router.dismissTo("/")} /><SoundKey />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, flexDirection: wide ? "row" : "column", alignItems: "center", justifyContent: "center", gap: wide ? 36 : 4, padding: 16, paddingBottom: safe.bottom + 20 }}>
        {!(typing && !roomy) && (
          <View style={{ alignItems: "center", gap: 12 }}>
            <Says>{busy ? LINES.making : first ? LINES.ask : LINES.askAgain}</Says>
            <Studigo width={roomy ? 290 : 200} height={short ? 120 : roomy ? 230 : 158} thinking={busy} />
          </View>
        )}
        <Tablet style={{ width: wide ? undefined : "100%", flexShrink: 1, flexBasis: wide ? 480 * grow : undefined, maxWidth: 480 * grow, gap: 14 }}>
          <Title>What are you learning?</Title>
          <TextInput ref={field} accessibilityLabel="What are you learning?" value={answer} onChangeText={(text) => { setAnswer(text); setProblem(null); }} placeholder="Type your own" placeholderTextColor={C.soft} maxLength={200} autoCorrect={false} returnKeyType="done" editable={!busy}
            style={{ minHeight: 56, paddingHorizontal: 16, borderRadius: 16, borderWidth: 3, borderColor: C.stoneLip, backgroundColor: "#fffdf6", fontFamily: F.name, fontSize: 21, color: C.ink }} />
          <View accessibilityLabel="Ideas" style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, rowGap: 12 }}>
            {IDEAS.map((idea) => <Key key={idea} size="small" tone={chosen === idea ? "gem" : "stone"} sound="pick" disabled={busy} label={idea} onPress={() => { setAnswer(ideaAnswer(idea)); setProblem(null); if (idea === "Something else") field.current?.focus(); }} style={{ flexGrow: 1, flexBasis: "45%" }} />)}
          </View>
          {alert}
          <Key size="big" slant wide disabled={busy} label={busy ? "Making it" : "Make my island"} onPress={() => void make(classFields(answer))} />
        </Tablet>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
