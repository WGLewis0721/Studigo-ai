"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { PALETTES, itemKey, itemName, paintSkin, type Item, type SkeletonId } from "@/lib/skins";

const SIZE = 320;
const drawings = new Map<SkeletonId, Promise<ImageData>>();
const painted = new Map<string, ImageData>();

function drawing(skeleton: SkeletonId): Promise<ImageData> {
  let ready = drawings.get(skeleton);
  if (!ready) {
    ready = new Promise<ImageData>((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SIZE;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) { reject(new Error("No canvas")); return; }
        context.drawImage(image, 0, 0, SIZE, SIZE);
        resolve(context.getImageData(0, 0, SIZE, SIZE));
      };
      image.onerror = () => { drawings.delete(skeleton); reject(new Error(`Missing drawing: ${skeleton}`)); };
      image.src = `/play/bases/${skeleton}.webp`;
    });
    drawings.set(skeleton, ready);
  }
  return ready;
}

/** One item in its skin, painted here from the single drawing of its skeleton. */
export function ItemArt({ item, size = 120, label, shadow = false }: {
  item: Item; size?: number | string;
  /** Give it a name when nothing beside it does. */
  label?: boolean;
  /** Only its shape, for something not won yet. */
  shadow?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = itemKey(item);
  useEffect(() => {
    let gone = false;
    const show = (pixels: ImageData) => { if (!gone) ref.current?.getContext("2d")?.putImageData(pixels, 0, 0); };
    const ready = painted.get(key);
    if (ready) show(ready);
    else drawing(item.skeleton).then((base) => {
      const pixels = new ImageData(paintSkin(base.data, SIZE, SIZE, item), SIZE, SIZE);
      if (painted.size > 120) painted.delete(painted.keys().next().value!);
      painted.set(key, pixels);
      show(pixels);
    }).catch(() => { /* a missing drawing leaves an empty spot, and the name beside it still reads */ });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds everything the item says
  }, [key]);
  return <canvas ref={ref} width={SIZE} height={SIZE} className="pItemArt" data-shadow={shadow || undefined} data-glow={item.finish === "glow" || undefined} style={{ width: size, height: size, "--glow": PALETTES[item.palette].main } as CSSProperties} role={label ? "img" : undefined} aria-label={label ? itemName(item) : undefined} aria-hidden={label ? undefined : true} />;
}
