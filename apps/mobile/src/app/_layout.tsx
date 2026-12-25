import { BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque/700Bold";
import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque/800ExtraBold";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import { openTheLine } from "~/lib/api";
import { forget } from "~/lib/facts";
import { supabase, useSession } from "~/lib/session";
import { change } from "~/studigo/him";
import { StudigoHost } from "~/studigo/studigo";
import { LikeABrowser } from "~/ui/like-a-browser";
import { C } from "~/ui/theme";

openTheLine();
void SplashScreen.preventAutoHideAsync();
// what one student saw is never shown to the next one on the same phone
supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") { change({ worn: null }); void forget(); } });

export default function Layout() {
  const session = useSession();
  const [ready, problem] = useFonts({ BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold, Figtree_500Medium, Figtree_700Bold });
  const open = session !== undefined && (ready || Boolean(problem));
  useEffect(() => { if (open) void SplashScreen.hideAsync(); }, [open]);
  if (!open) return <View style={{ flex: 1, backgroundColor: C.night }} />;
  return (
    <LikeABrowser>
      <View style={{ flex: 1, backgroundColor: C.night }}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, animation: "fade", contentStyle: { backgroundColor: C.night } }}>
          <Stack.Protected guard={Boolean(session)}>
            <Stack.Screen name="index" />
            <Stack.Screen name="new" />
            <Stack.Screen name="grown-ups" />
            <Stack.Screen name="finds" />
            <Stack.Screen name="closet" />
            <Stack.Screen name="about-me" />
            <Stack.Screen name="pack" />
            <Stack.Screen name="class/[roomId]/index" />
            <Stack.Screen name="class/[roomId]/quiz" options={{ gestureEnabled: false }} />
            <Stack.Screen name="class/[roomId]/lesson" />
            <Stack.Screen name="class/[roomId]/talk" />
            <Stack.Screen name="class/[roomId]/test" />
            <Stack.Screen name="class/[roomId]/bag" />
          </Stack.Protected>
          <Stack.Protected guard={!session}><Stack.Screen name="sign-in" /></Stack.Protected>
        </Stack>
        <StudigoHost />
      </View>
    </LikeABrowser>
  );
}
