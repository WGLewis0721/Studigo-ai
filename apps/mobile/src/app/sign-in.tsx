import { useImperativeHandle, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from "react-native";
import { supabase } from "~/lib/session";
import { Studigo } from "~/studigo/studigo";
import { Body, Key, Says, Sky, Tablet, Title } from "~/ui/kit";
import { C, F, useScreen } from "~/ui/theme";
import { useTyping } from "~/ui/typing";

type Doing = "signIn" | "signUp";
const SITE = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");

/** The one step that needs a grown-up. After it, the game opens by itself every time. */
export default function SignIn() {
  const { safe, wide, short, roomy, grow } = useScreen(), typing = useTyping(), secret = useRef<TextInput>(null);
  const [doing, setDoing] = useState<Doing>("signIn"), [name, setName] = useState(""), [email, setEmail] = useState(""), [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null);
  const making = doing === "signUp";

  async function go() {
    const address = email.trim().toLowerCase();
    setNotice(null);
    if (!address || !password) return setProblem("Enter your email and password.");
    if (making && password.length < 8) return setProblem("Use at least 8 characters for your password.");
    setBusy(true); setProblem(null);
    try {
      if (making) {
        const { data, error } = await supabase.auth.signUp({ email: address, password, options: { ...(name.trim() ? { data: { full_name: name.trim() } } : {}), emailRedirectTo: `${SITE}/auth/callback` } });
        if (error) setProblem("Could not create that account. If you already have one, sign in.");
        else if (!data.session) { setNotice(`Check ${address} for a confirmation link, then sign in here.`); setDoing("signIn"); }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error) setProblem(error.message === "Invalid login credentials" ? "That email and password don't match an account." : error.status ? error.message : "Can't reach Studigo right now. Check the internet and try again.");
      }
    } catch { setProblem("Can't reach Studigo right now. Check the internet and try again."); }
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Sky dim={0.4} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", gap: wide ? 40 : 10, flexDirection: wide ? "row" : "column", padding: 16, paddingTop: safe.top + 12, paddingBottom: safe.bottom + 20 }}>
        {!(typing && !roomy) && (
          <View style={{ alignItems: "center", gap: 14 }}>
            <Says>I need a grown-up for this one bit. Then it's all us.</Says>
            {/* one hello is enough, however often the keyboard comes and goes */}
            <Studigo pose="wave" width={short ? 190 : roomy ? 420 : 270} height={short ? 140 : roomy ? 330 : 210} touch={false} news={email ? null : "sessionReturn"} />
          </View>
        )}
        <Tablet style={{ width: "100%", maxWidth: 420 * grow, gap: 14 }}>
          <Title>{making ? "Make an account" : "Sign in"}</Title>
          {making && <Field label="Name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" returnKeyType="next" />}
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" keyboardType="email-address" returnKeyType="next" onSubmitEditing={() => secret.current?.focus()} />
          <Field label="Password" hint={making ? "At least 8 characters" : undefined} input={secret} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={making ? "new-password" : "current-password"} textContentType={making ? "newPassword" : "password"} returnKeyType="go" onSubmitEditing={() => void go()} />
          {problem && <Text accessibilityRole="alert" selectable style={{ fontFamily: F.firm, fontSize: 16, lineHeight: 22, color: "#8c2f0b" }}>{problem}</Text>}
          {notice && <Body>{notice}</Body>}
          <Key wide slant label={busy ? "One moment" : making ? "Create account" : "Sign in"} disabled={busy} onPress={() => void go()} />
          <Pressable accessibilityRole="button" onPress={() => { setDoing(making ? "signIn" : "signUp"); setProblem(null); }} style={{ minHeight: 44, justifyContent: "center", alignItems: "center" }}>
            <Text style={{ fontFamily: F.firm, fontSize: 16, color: C.gemLip }}>{making ? "I already have an account" : "New here? Make an account"}</Text>
          </Pressable>
        </Tablet>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, hint, input, ...props }: TextInputProps & { label: string; hint?: string; input?: React.Ref<TextInput> }) {
  const [on, setOn] = useState(false), field = useRef<TextInput>(null);
  useImperativeHandle(input, () => field.current!);
  return (
    <View style={{ gap: 5 }}>
      {/* a tap on the word goes to its box, and a screen reader hears the box say the word itself */}
      <Pressable accessible={false} onPress={() => field.current?.focus()}><Text accessible={false} importantForAccessibility="no" style={{ fontFamily: F.firm, fontSize: 16, color: C.ink }}>{label}</Text></Pressable>
      <TextInput ref={field} accessibilityLabel={label} accessibilityHint={hint} placeholder={hint} placeholderTextColor={C.soft} {...props} onFocus={() => setOn(true)} onBlur={() => setOn(false)}
        style={{ minHeight: 52, paddingHorizontal: 14, borderRadius: 14, borderWidth: 3, borderColor: on ? C.gemLip : C.stoneLip, backgroundColor: "#fffdf6", fontFamily: F.read, fontSize: 18, color: C.ink }} />
    </View>
  );
}
