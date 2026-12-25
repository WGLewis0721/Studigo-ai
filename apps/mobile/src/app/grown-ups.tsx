import { useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { supabase, useSession } from "~/lib/session";
import { Body, Key, Round, Sky, Tablet, Title } from "~/ui/kit";
import { useScreen } from "~/ui/theme";

/** The grown-ups' corner. Plain words, and nothing a child needs. */
export default function GrownUps() {
  const { safe, grow } = useScreen(), router = useRouter(), session = useSession();
  return (
    <View style={{ flex: 1 }}>
      <Sky />
      <View style={{ alignItems: "flex-start", paddingHorizontal: 14, paddingTop: safe.top + 10 }}><Round icon="back" label="Back to the island" sound="next" onPress={() => router.back()} /></View>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 16, paddingBottom: safe.bottom + 20, alignItems: "center" }}>
        <Tablet style={{ width: "100%", maxWidth: 520 * grow, gap: 14 }}>
          <Title>For grown-ups</Title>
          <Body>Signed in as {session?.user.email ?? "your account"}. Everything your child does here is saved to this account, so it is the same on the website.</Body>
          <Body>Studigo only asks about pages from your child's own classes. He never shows ads, and nothing is sold on your child's screens.</Body>
          <Key wide tone="stone" label="Sign out" onPress={() => void supabase.auth.signOut({ scope: "local" })} />
        </Tablet>
      </ScrollView>
    </View>
  );
}
