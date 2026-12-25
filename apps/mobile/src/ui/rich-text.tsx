import { Text, View } from "react-native";
import { parseRichText, type Inline, type ListBlock } from "@/lib/rich-text";
import { C, F } from "./theme";

const Words = ({ inline, size, strong = false }: { inline: Inline[]; size: number; strong?: boolean }) => (
  <Text style={{ flexShrink: 1, fontFamily: strong ? F.name : F.read, fontSize: size, lineHeight: size * 1.42, color: C.ink }}>
    {inline.map((part, i) => part.type === "bold" ? <Text key={i} style={{ fontFamily: F.firm }}>{part.value}</Text> : part.type === "italic" ? <Text key={i} style={{ fontStyle: "italic" }}>{part.value}</Text>
      // the page it came from is one tap away, so the little number is left out
      : part.type === "cite" ? null : <Text key={i}>{part.value}</Text>)}
  </Text>
);
function List({ block, size, deep = false }: { block: ListBlock; size: number; deep?: boolean }) {
  return (
    <View style={{ gap: 5, paddingLeft: deep ? 14 : 0 }}>
      {block.items.map((item, i) => (
        <View key={i} style={{ gap: 5 }}>
          <View style={{ flexDirection: "row", gap: 9 }}><Text style={{ minWidth: 16, fontFamily: F.firm, fontSize: size, lineHeight: size * 1.42, color: C.gemLip }}>{block.ordered ? `${i + 1}.` : "•"}</Text><Words inline={item.inline} size={size} /></View>
          {item.sublist && <List block={item.sublist} size={size} deep />}
        </View>
      ))}
    </View>
  );
}

/** What he writes: paragraphs, lists and strong words. `strong` is for a question he is asking. */
export const RichText = ({ text, size = 18, strong = false }: { text: string; size?: number; strong?: boolean }) => (
  <View style={{ gap: 10 }}>
    {parseRichText(text).map((block, i) => block.type === "list" ? <List key={i} block={block} size={size} /> : <Words key={i} inline={block.inline} size={size} strong={strong || block.type === "heading"} />)}
  </View>
);
