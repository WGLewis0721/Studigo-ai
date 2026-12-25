import { inflateSync } from "fflate";
import { Image } from "expo-image";
import { useMemo } from "react";
import { itemKey, itemName, paintSkin, plainRound, type Item, type Skin } from "@/lib/skins";
import packed from "~/packed/drawings.json";
import { fromBase64, png, toBase64 } from "./png";

const drawings: Record<string, string> = packed.pixels, raw = new Map<string, Uint8ClampedArray>(), painted = new Map<string, string>();

function paint(item: Item): string | null {
  const key = itemKey(item), done = painted.get(key);
  if (done) return done;
  let base = raw.get(item.skeleton);
  if (!base) {
    const kept = drawings[item.skeleton];
    if (!kept) return null;
    base = new Uint8ClampedArray(inflateSync(fromBase64(kept)));
    raw.set(item.skeleton, base);
  }
  return keep(key, base, packed.size, item);
}
function keep(key: string, base: Uint8ClampedArray, size: number, skin: Skin): string {
  const picture = `data:image/png;base64,${toBase64(png(paintSkin(base, size, size, skin), size, size))}`;
  if (painted.size > 80) painted.delete(painted.keys().next().value!);
  painted.set(key, picture);
  return picture;
}

/** One item in its skin, painted on the phone from the single drawing of its shape. */
export function ItemArt({ item, size, faint = false, label = false }: { item: Item; size: number; /** Not won yet. */ faint?: boolean; label?: boolean }) {
  const uri = useMemo(() => paint(item), [itemKey(item)]); // eslint-disable-line react-hooks/exhaustive-deps -- the key holds everything the item says
  return uri ? <Image source={{ uri }} style={{ width: size, height: size, opacity: faint ? 0.42 : 1 }} contentFit="contain" accessibilityLabel={label ? itemName(item) : undefined} accessible={label} /> : null;
}

const DOT = 96;
/** A skin on a plain round, for picking one. */
export function Swatch({ skin, size }: { skin: Skin; size: number }) {
  const key = `dot.${skin.palette}.${skin.pattern}.${skin.finish}`;
  return <Image source={{ uri: useMemo(() => painted.get(key) ?? keep(key, plainRound(DOT), DOT, skin), [key]) }} style={{ width: size, height: size }} />; // eslint-disable-line react-hooks/exhaustive-deps -- the key holds everything the skin says
}
