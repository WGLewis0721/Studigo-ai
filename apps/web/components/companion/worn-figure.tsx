"use client";

import { useWardrobe } from "@/components/rewards/wardrobe-provider";
import { stageSprite } from "@/lib/companion-outfit";
import { StudigoFigure } from "./figure";

/** The still figure inside a room, in whatever he has on. */
export function WornFigure(props: Parameters<typeof StudigoFigure>[0]) {
  const { outfit } = useWardrobe();
  if (!outfit) return <StudigoFigure {...props} />;
  const { pose, size = 88, label } = props;
  // eslint-disable-next-line @next/next/no-img-element -- a small, pre-sized drawing
  return <img className="studigoFigure" data-worn src={stageSprite(pose, outfit)} width={size} height={size} alt={label ?? ""} decoding="async" />;
}
