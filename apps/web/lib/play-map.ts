import type { LearnerProfile } from "@studigo/learning";
import type { PadState } from "./play-world";

/** Where a pad sits on the trail: `x` in percent across it, `y` in pixels down from its top. */
export type MapSpot = { x: number; y: number };

/** Left, middle, right, middle, left, middle: two pads in a column at most, so the trail bends. */
const COLUMNS = [50, 76, 76, 50, 24, 24] as const;
const FIRST = 96;
const STEP = 232;

/** What the saved answers say about one topic. Without a profile, all it knows is whether it was opened. */
export function padState(profile: LearnerProfile | null | undefined, reading = false): PadState {
  if (!profile) return reading ? "awake" : "asleep";
  if (profile.needsCheck) return "slipped";
  if (profile.retained.earned) return "kept";
  if (profile.independent.earned) return "won";
  if (reading || profile.assisted.earned || profile.lastPracticedAt) return "awake";
  return "asleep";
}

const LINES: Record<PadState, string> = {
  asleep: "Haven't been here yet.",
  awake: "You've started this one.",
  won: "You did this one on your own.",
  kept: "Still got it. Days later.",
  slipped: "This one got away. Go get it back.",
};

/** One line for a child. The title is accepted for callers that show it beside the line. */
export function padLine(state: PadState, _title?: string): string {
  return LINES[state];
}

/** One spot for each topic, then one for the test-day gate at the end of the trail. */
export function mapPath(count: number): MapSpot[] {
  const topics = Math.max(1, Math.floor(count) || 1);
  return Array.from({ length: topics + 1 }, (_, i) => ({ x: COLUMNS[i % COLUMNS.length], y: FIRST + i * STEP }));
}
