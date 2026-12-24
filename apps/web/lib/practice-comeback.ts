// What a student reads when a question comes back. Safe for the browser.

export type ComebackNote = {
  missedAt: string;
  /** They got it right, but said they were guessing. */
  guessed: boolean;
  /** The same type of math problem with new numbers, not the same question. */
  similar: boolean;
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "yesterday", "on Monday", "last week". Days are the student's own calendar days. */
export function whenItWas(iso: string, now: Date): string {
  const then = new Date(iso);
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const ago = Math.round((day(now) - day(then)) / 86_400_000);
  if (ago <= 0) return "earlier today";
  if (ago === 1) return "yesterday";
  if (ago < 7) return `on ${DAYS[then.getDay()]}`;
  return ago < 14 ? "last week" : "a while ago";
}

export function comebackIntro(note: ComebackNote, now: Date): string {
  const when = whenItWas(note.missedAt, now);
  if (note.guessed) return note.similar ? `You guessed one like this ${when}. Let's see if you know it now.` : `You guessed this one ${when}. Let's see if you know it now.`;
  return note.similar ? `You missed one like this ${when}. New numbers, same idea.` : `You missed this one ${when}. Here's another shot at it.`;
}

export function comebackResult(note: ComebackNote, isCorrect: boolean, now: Date): string {
  if (!isCorrect) return "This one's tough. I'll bring it back so you can beat it.";
  if (note.guessed) return "No guessing this time. You know it.";
  return `You missed it ${whenItWas(note.missedAt, now)}. Not today!`;
}

export function comebacksWaiting(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "One question you missed is ready for another try." : `${count} questions you missed are ready for another try.`;
}
