/**
 * A grown-up check, not security: anyone can work out seventeen times six. It only
 * keeps a child from wandering into the grown-up area by accident.
 */
export type DoorQuestion = { prompt: string; answer: number };

const WORDS: Record<number, string> = {
  3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine',
  12: 'twelve', 13: 'thirteen', 14: 'fourteen', 15: 'fifteen', 16: 'sixteen', 17: 'seventeen', 18: 'eighteen', 19: 'nineteen'
};
const BIG = [12, 13, 14, 15, 16, 17, 18, 19];
const SMALL = [3, 4, 5, 6, 7, 8, 9];

function make(random: () => number): DoorQuestion {
  const left = BIG[Math.floor(random() * BIG.length)]!;
  const right = SMALL[Math.floor(random() * SMALL.length)]!;
  return { prompt: `Type the answer: ${WORDS[left]} times ${WORDS[right]}`, answer: left * right };
}

/** A new question each time. A repeat of the last answer is redrawn, but only a few times, so a flat random source cannot hang it. */
export function doorQuestion(random: () => number = Math.random, previousAnswer: number | null = null): DoorQuestion {
  let question = make(random);
  for (let tries = 0; question.answer === previousAnswer && tries < 20; tries++) question = make(random);
  return question;
}

export function isDoorAnswer(question: DoorQuestion, typed: string): boolean {
  const value = typed.trim();
  return /^\d{1,4}$/.test(value) && Number(value) === question.answer;
}
