import { useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { supabase, useSession } from "~/lib/session";
import { Body, Key, Round, Sky, Tablet, Title } from "~/ui/kit";
import { useScreen } from "~/ui/theme";

/** The grown-ups' corner. Plain words, and nothing a child needs. */
export default function GrownUps() {
  const { safe } = useScreen(), router = useRouter(), session = useSession();
  return (
    <View style={{ flex: 1 }}>
      <Sky />
      <ScrollView contentContainerStyle={{ gap: 16, padding: 16, paddingTop: safe.top + 12, paddingBottom: safe.bottom + 20, alignItems: "center" }}>
        <View style={{ alignSelf: "stretch", alignItems: "flex-start" }}><Round icon="back" label="Back to the island" sound="next" onPress={() => router.back()} /></View>
        <Tablet style={{ width: "100%", maxWidth: 520, gap: 14 }}>
          <Title>For grown-ups</Title>
          <Body>Signed in as {session?.user.email ?? "your account"}. Everything your child does here is saved to this account, so it is the same on the website.</Body>
          <Body>Studigo only asks about pages from your child's own classes. He never shows ads, and nothing is sold on your child's screens.</Body>
          <Key wide tone="stone" label="Sign out" onPress={() => void supabase.auth.signOut({ scope: "local" })} />
        </Tablet>
      </ScrollView>
    </View>
  );
}
