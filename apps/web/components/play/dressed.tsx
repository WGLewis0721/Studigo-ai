import "./dressed.css";
import type { CSSProperties } from "react";
import { StudigoFigure } from "@/components/companion/figure";
import { MOVED, PIVOT, WORN, layers, type FigurePose, type Spot } from "@/lib/dress";
import { itemKey, type Item } from "@/lib/skins";
import { ItemArt } from "./item-art";

/**
 * A stand-in only, and it must not ship: William wants what he wears to be on his body, not laid over a picture.
 * The 3D gear on the animation branch (scripts/character/goggles.py, CharacterView.wear) takes its place.
 * The size is the side of the square he stands in.
 */
export function Dressed({ outfit, pose = "center", size, label, lively }: { outfit: readonly Item[]; pose?: FigurePose; size: number | string; label?: string; /** He breathes. */ lively?: boolean }) {
  const all = layers(outfit), behind = all.filter((item) => WORN[item.skeleton]?.behind), front = all.filter((item) => !WORN[item.skeleton]?.behind);
  return (
    <span className="pDressed" data-lively={lively || undefined} style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      {behind.map((item) => <WornItem key={itemKey(item)} item={item} pose={pose} />)}
      <StudigoFigure pose={pose} size={540} />
      {front.map((item) => <WornItem key={itemKey(item)} item={item} pose={pose} />)}
    </span>
  );
}

function WornItem({ item, pose }: { item: Item; pose: FigurePose }) {
  const worn = WORN[item.skeleton];
  return worn ? worn.spots.map((spot) => (
    <span key={spot.on} className="pWorn" style={moved(spot, pose)}>
      <span className="pWornSpot" data-half={spot.half} data-cut={worn.cut} style={{ left: `${spot.left}%`, top: `${spot.top}%`, width: `${spot.size}%`, height: `${spot.tall ?? spot.size}%`, rotate: spot.turn ? `${spot.turn}deg` : undefined }}>
        <ItemArt item={item} size="100%" />
      </span>
    </span>
  )) : null;
}

function moved(spot: Spot, pose: FigurePose): CSSProperties {
  const [x, y] = PIVOT[spot.on], move = pose === "center" ? undefined : MOVED[pose][spot.on];
  return { transformOrigin: `${x}% ${y}%`, transform: move ? `translate(${move.x}%, ${move.y}%) rotate(${move.turn ?? 0}deg) scale(${move.scale ?? 1})` : undefined };
}
