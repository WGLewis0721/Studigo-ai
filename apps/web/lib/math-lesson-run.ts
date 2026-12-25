import type { LessonChoice, LessonMove, MathLesson } from "./math-lesson";

/** Where the student is in the math part of a lesson. Kept on the screen only: it is practice with help, never evidence. */
export type MathPlace = {
  part: "watch" | "together";
  /** Moves already on the tablet. */
  done: number;
  /** Lines tried and crossed out on this move. */
  crossed: number[];
  /** What the last tap was. */
  last: "right" | "wrong" | null;
};

export const MATH_START: MathPlace = { part: "watch", done: 0, crossed: [], last: null };

export type MathNow = {
  start: string;
  /** Lines worked out so far, the newest last. */
  lines: string[];
  /** The move on the tablet: the one just made while watching, the one to make when it is the student's turn. */
  move: string | null;
  bubble: string;
  /** The answer put back into the first line, once the last line is up. */
  check: string | null;
  choices: LessonChoice[];
  /** The key that moves on. Null while a line has to be picked. */
  key: string | null;
  over: boolean;
};

const CHEERS = ["Yes. What comes next?", "That's the one. Keep going.", "Nice. Next move."];

export function mathNow(math: MathLesson, place: MathPlace): MathNow {
  const work = math[place.part], total = work.moves.length, made = work.moves[place.done - 1] as LessonMove | undefined, ahead = work.moves[place.done] as LessonMove | undefined;
  const base = { start: work.start, lines: work.moves.slice(0, place.done).map((move) => move.line), check: ahead ? null : work.check };
  if (place.part === "watch") {
    return {
      ...base, choices: [], over: false,
      move: made?.say ?? null, bubble: made ? made.why : `Watch me do one. ${work.goal}`, key: place.done === 0 ? "Go" : place.done < total ? "Next" : "My turn"
    };
  }
  if (!ahead) return { ...base, move: null, bubble: work.check ? "It checks out. We make a good team." : "Solved. We make a good team.", choices: [], key: "Next", over: true };
  const missed = place.last === "wrong" ? ahead.choices[place.crossed.at(-1) ?? -1]?.why : null;
  return {
    ...base, move: ahead.say, choices: ahead.choices, over: false, key: ahead.choices.length ? null : "Next",
    bubble: missed ? `Not that one. ${missed}`
      : !ahead.choices.length ? `I'll do this move. ${ahead.why}`
        : place.done === 0 ? "Now you. Which line comes next?" : place.last === "right" ? CHEERS[place.done % CHEERS.length]! : "Which line comes next?"
  };
}

/** The key was pressed. Null when the math part is finished. */
export function mathNext(math: MathLesson, place: MathPlace): MathPlace | null {
  const total = math[place.part].moves.length;
  if (place.done < total) return { ...place, done: place.done + 1, crossed: [], last: null };
  return place.part === "watch" ? { part: "together", done: 0, crossed: [], last: null } : null;
}

/** A line was tapped. The right one goes on the tablet, a wrong one is crossed out with its reason. */
export function mathTap(math: MathLesson, place: MathPlace, index: number): MathPlace {
  const choice = place.part === "together" ? math.together.moves[place.done]?.choices[index] : undefined;
  if (!choice || place.crossed.includes(index)) return place;
  return choice.why === null ? { ...place, done: place.done + 1, crossed: [], last: "right" } : { ...place, crossed: [...place.crossed, index], last: "wrong" };
}
