import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { Tablet } from "./kit";
import { useScreen } from "./theme";

/** A small tablet over the screen, for one question. A tap beside it puts it away. */
export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const { safe, roomy, grow } = useScreen();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={["portrait", "landscape"]} statusBarTranslucent>
      <KeyboardAvoidingView accessibilityViewIsModal behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: roomy ? "center" : "flex-end", alignItems: "center", padding: 12, paddingBottom: safe.bottom + 12 }}>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(31,17,71,0.62)" }]} />
        <View accessibilityLabel={label} style={{ width: "100%", maxWidth: 460 * grow }}><Tablet style={{ gap: 14 }}>{children}</Tablet></View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
