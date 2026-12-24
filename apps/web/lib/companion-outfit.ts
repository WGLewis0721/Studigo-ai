/** Where his drawings are. Every pose has a dressed version for each outfit. */
export const SPRITES = "/mascot/companion";

/** His waist-up drawing in a pose, wearing something or not. */
export function windowSprite(pose: string, outfit: string | null = null): string {
  if (!outfit) return `${SPRITES}/${pose}.webp`;
  return pose === "center" ? `${SPRITES}/dressed/${outfit}.webp` : `${SPRITES}/dressed/${outfit}/${pose}.webp`;
}

/** The full-body art has no dressed version, so when he has something on, these waist-up poses stand in. */
const STAND_IN: Record<string, string> = { wave: "celebrate", leap: "celebrate", read: "down" };
export function stageSprite(pose: string, outfit: string | null = null, bust = outfit !== null): string {
  return bust ? windowSprite(STAND_IN[pose] ?? pose, outfit) : `${SPRITES}/full/${pose}.webp`;
}
