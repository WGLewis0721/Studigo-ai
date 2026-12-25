import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { ALLOWED_MIME_TYPES } from "@studigo/documents";
import { bagLine, fileTitle, STATUS_WORD, type BagStatus } from "@/lib/play-first";
import type { StudyDocument } from "@/lib/rooms";
import { useBag } from "@/lib/use-bag";
import { useClass } from "~/lib/facts";
import type { Picked } from "~/lib/session";
import { useHim } from "~/studigo/him";
import { Studigo } from "~/studigo/studigo";
import { Body, Key, Round, Says, Sky, SoundKey, Tablet, Title } from "~/ui/kit";
import { LINES } from "~/ui/lines";
import { Sheet } from "~/ui/sheet";
import { C, F, useScreen } from "~/ui/theme";
import { Waiting } from "~/ui/waiting";

/** One class's files. Taking a picture of a page is the quickest way in, so it is the big key. */
export default function Bag() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>(), { data, failed, reload } = useClass(roomId);
  return data ? <Files roomId={roomId} documents={data.documents} onChanged={() => void reload()} /> : <Waiting failed={failed} onRetry={() => void reload()} />;
}

const PHOTO: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.85, exif: false, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible };
/** A photo has no name worth reading. The day and time tell two of them apart. */
const photoName = (kind: string, i: number) => { const now = new Date(); return `Page photo ${now.getMonth() + 1}-${now.getDate()} ${now.getHours()}.${String(now.getMinutes()).padStart(2, "0")}.${String(now.getSeconds()).padStart(2, "0")}${i ? ` ${i + 1}` : ""}.${kind}`; };
const photos = (picked: ImagePicker.ImagePickerResult): Picked[] => picked.canceled ? [] : picked.assets.map((asset, i) => {
  const type = asset.mimeType ?? "image/jpeg";
  return { name: photoName(type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg", i), size: asset.fileSize ?? asset.file?.size ?? 1, type, uri: asset.uri, file: asset.file };
});

function Files({ roomId, documents, onChanged }: { roomId: string; documents: StudyDocument[]; onChanged: () => void }) {
  const { safe, wide, short, roomy, grow } = useScreen(), router = useRouter(), words = useHim((him) => him.words), { files, add, takeOut, problem } = useBag({ roomId, documents, onChanged }), [trouble, setTrouble] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false), [going, setGoing] = useState<{ id: string; name: string } | null>(null), [busy, setBusy] = useState(false);
  const stuck = files.some((file) => file.status === "stuck"), reading = files.some((file) => file.status === "reading"), ready = !reading && files.some((file) => file.status === "ready" || file.status === "partial"), said = trouble ?? problem;

  const take = async (pick: () => Promise<Picked[]>) => {
    setTrouble(null);
    try { const got = await pick(); if (got.length) add(got as unknown as File[]); } catch { setTrouble("That didn't open. Try once more."); }
  };
  const camera = () => take(async () => {
    if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) { setTrouble(LINES.noCamera); return []; }
    return photos(await ImagePicker.launchCameraAsync(PHOTO));
  });
  const library = () => take(async () => photos(await ImagePicker.launchImageLibraryAsync({ ...PHOTO, allowsMultipleSelection: true, selectionLimit: 10, orderedSelection: true })));
  const document = () => take(async () => {
    const picked = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: [...ALLOWED_MIME_TYPES] });
    return picked.canceled ? [] : picked.assets.map((asset) => ({ name: asset.name, size: asset.size ?? asset.file?.size ?? 1, type: asset.mimeType ?? "", uri: asset.uri, file: asset.file }));
  });
  const home = () => router.dismissTo({ pathname: "/class/[roomId]", params: { roomId } });

  return (
    <View style={{ flex: 1 }}>
      <Sky dim={0.45} />
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: safe.top + 10 }}><Round icon="back" label="Back to your island" sound="next" onPress={home} /><SoundKey /></View>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", flexDirection: wide ? "row" : "column", gap: wide ? 36 : 6, padding: 16, paddingBottom: safe.bottom + 20 }}>
        <View style={{ alignItems: "center", gap: 14 }}>
          <Says>{words ?? bagLine(files)}</Says>
          <Studigo pose={ready && !stuck ? "celebrate" : files.length ? "read" : "center"} width={short ? 170 : roomy ? 340 : 230} height={short ? 130 : roomy ? 265 : 178} thinking={reading} news={ready && !stuck ? "cardGood" : null} />
        </View>
        <Tablet style={{ width: "100%", maxWidth: 460 * grow, flexShrink: 1, gap: 14 }}>
          <Title>My stuff</Title>
          {ready ? <Key size="big" slant wide sound="portal" label="Go to my island" onPress={home} /> : <Key size="big" slant wide label="Take a picture" note="Of a page or your notes" onPress={() => void camera()} />}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {ready && <Key size="small" tone="stone" label="Picture" spoken="Take a picture" onPress={() => void camera()} style={{ flex: 1 }} />}
            <Key size="small" tone="stone" label="Photos" spoken="Pick from your photos" onPress={() => void library()} style={{ flex: 1 }} />
            <Key size="small" tone="stone" label="Files" spoken="Pick a file" onPress={() => void document()} style={{ flex: 1 }} />
          </View>
          {said && <Text accessibilityRole="alert" style={{ fontFamily: F.firm, fontSize: 16, lineHeight: 22, color: "#8c2f0b" }}>{said}</Text>}
          {files.length > 0 && (
            <View accessibilityLabel="Your files" style={{ gap: 12, marginTop: 4 }}>
              {files.map((file) => (
                <View key={file.id} accessible={!sorting} accessibilityLabel={`${fileTitle(file.name)}. ${STATUS_WORD[file.status]}`} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Mark status={file.status} />
                  <Text numberOfLines={2} style={{ flex: 1, fontFamily: F.firm, fontSize: 17 * grow, lineHeight: 22 * grow, color: C.ink }}>{fileTitle(file.name)}</Text>
                  {sorting ? <Key size="small" tone="stone" label="Take out" spoken={`Take out ${fileTitle(file.name)}`} onPress={() => setGoing({ id: file.id, name: fileTitle(file.name) })} /> : <Text style={{ fontFamily: F.firm, fontSize: 15, color: C.soft }}>{STATUS_WORD[file.status]}</Text>}
                </View>
              ))}
            </View>
          )}
          {files.length > 0 && (
            <Pressable accessibilityRole="button" onPress={() => setSorting(!sorting)} style={{ minHeight: 44, justifyContent: "center", alignSelf: "center", paddingHorizontal: 12 }}>
              <Text style={{ fontFamily: F.firm, fontSize: 16 * grow, color: C.soft, textDecorationLine: "underline" }}>{sorting ? "Done" : "Take a file out"}</Text>
            </Pressable>
          )}
        </Tablet>
      </ScrollView>
      <Sheet open={going !== null} onClose={() => { if (!busy) setGoing(null); }} label="Take a file out">
        <Title size={22}>{`Take out ${going?.name ?? "this file"}?`}</Title>
        <Body>I won't ask about these pages any more.</Body>
        <Key wide size="small" tone="gem" label="Keep it" disabled={busy} onPress={() => setGoing(null)} />
        <Key wide size="small" tone="stone" label="Take it out" disabled={busy} onPress={() => {
          setBusy(true);
          void takeOut(going!.id).finally(() => { setBusy(false); setGoing(null); if (files.length < 2) setSorting(false); });
        }} />
      </Sheet>
    </View>
  );
}

const TINT: Record<BagStatus, string> = { reading: C.gold, ready: C.gem, partial: C.gold, stuck: C.ember };
/** Each state has its own shape and its own word. Color only adds to them. */
const Mark = ({ status }: { status: BagStatus }) => (
  <View style={{ width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: TINT[status] }}>
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round">
      {status === "reading" && <Circle cx={12} cy={12} r={8} strokeDasharray="4 3.2" />}
      {status === "ready" && <Path d="M7 12.6 10.4 16 17 8.6" />}
      {status === "partial" && <><Circle cx={12} cy={12} r={8} /><Path d="M12 4a8 8 0 0 1 0 16z" fill={C.ink} /></>}
      {status === "stuck" && <><Circle cx={12} cy={12} r={8} /><Path d="m13.4 7.5-2.6 4.4 2.8 1.6-2.4 4.2" /></>}
    </Svg>
  </View>
);
