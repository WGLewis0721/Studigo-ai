import type { AmbiguityReason, ArithmeticStep, Diagnosis, ErrorKind, RuleId, UnsupportedReason } from "@studigo/math";

// ---------------------------------------------------------------------------
// What Studigo says about math.
//
// The engine decides what is right, what is wrong and why. This file only puts
// that decision into words a child can use, so the words can never disagree
// with the math. Math inside a sentence is wrapped in backticks and drawn as
// math by the Coach panel.
// ---------------------------------------------------------------------------

export type Level = "simpler" | "standard" | "deeper";
export type MathMode = "show" | "coach" | "challenge";

type ByLevel = { simpler: string; standard: string; deeper: string };
const same = (text: string): ByLevel => ({ simpler: text, standard: text, deeper: text });

const quote = (math: string): string => `\`${math}\``;

/** A stable pick, so a resent message gets the same words back. */
export function pick(options: readonly string[], seed: string): string {
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return options[(hash >>> 0) % options.length]!;
}

export const KIND_NAMES: Record<ErrorKind, string | null> = {
  sign_error: "a sign slip",
  distribution: "a distributing slip",
  fraction_operation: "a fraction slip",
  combining_like_terms: "a like-terms slip",
  inverse_operation: "a balance slip",
  arithmetic_slip: "a number slip",
  order_of_operations: "an order slip",
  unclassified: null
};

type SlipWords = {
  /** What went wrong, as a rule the student can reuse. */
  why: ByLevel;
  /** One thing to do now. `focus` is safe to show: the engine never puts the right value in it. */
  next: (focus: string | null) => string;
};

const look = (withFocus: (focus: string) => string, without: string) => (focus: string | null) =>
  focus ? withFocus(quote(focus)) : without;

const SLIPS: Record<string, SlipWords> = {
  factor_not_applied_to_every_term: {
    why: {
      simpler: "The number outside the parentheses goes to everyone inside. Nobody gets left out.",
      standard: "The number outside the parentheses multiplies every term inside, not just the first one.",
      deeper: "Parentheses make one group. Two groups of `x - 3` means two `x`s and also two `-3`s, so every term gets multiplied."
    },
    next: look((f) => `Go back to ${f} and multiply each part inside.`, "Go back to the parentheses and multiply each part inside.")
  },
  negative_not_applied_to_every_term: {
    why: {
      simpler: "A minus sign in front of parentheses flips every sign inside.",
      standard: "A minus in front of parentheses changes the sign of every term inside.",
      deeper: "A minus in front of parentheses means times `-1`. So each term inside is multiplied by `-1`, and each sign flips."
    },
    next: look((f) => `Look at ${f} and flip the sign of each part inside.`, "Flip the sign of each part inside the parentheses.")
  },
  division_not_applied_to_every_term: {
    why: {
      simpler: "The bottom number divides everything on top, not just one piece.",
      standard: "The bottom number divides every term on top.",
      deeper: "A fraction bar holds the whole top together. Splitting it up means each term on top gets divided."
    },
    next: look((f) => `Try ${f} again and divide each part on top.`, "Divide each part on top by the bottom number.")
  },
  sign_lost_while_distributing: {
    why: {
      simpler: "You multiplied everyone. One plus or minus got mixed up on the way.",
      standard: "The multiplying is right, but one sign changed on the way out of the parentheses.",
      deeper: "Each term keeps its own sign when you multiply. A minus times a plus is a minus, and a minus times a minus is a plus."
    },
    next: look((f) => `Check each sign when you open up ${f}.`, "Check each sign when you open the parentheses.")
  },
  sign_changed_on_a_term: {
    why: {
      simpler: "A plus turned into a minus, or a minus turned into a plus.",
      standard: "One term switched its sign between these two lines.",
      deeper: "If nothing was done to a term, its sign has to stay the same on the next line."
    },
    next: look((f) => `Compare the sign on ${f} with the line above.`, "Compare each sign with the line above.")
  },
  sign_error_when_dividing: {
    why: {
      simpler: "The number is right. The sign is not.",
      standard: "The size of the answer is right, but the sign is flipped.",
      deeper: "Dividing two numbers with different signs gives a negative. Dividing two with the same sign gives a positive."
    },
    next: look((f) => `Divide by the number in front of the letter in ${f} again, and watch the sign.`, "Do the last division again and watch the sign.")
  },
  result_has_wrong_sign: {
    why: {
      simpler: "The number is right. The sign is not.",
      standard: "The size is right, but the sign is flipped.",
      deeper: "Before you work out the number, decide if the result should land above or below zero."
    },
    next: look((f) => `Work out ${f} again. Is it more than zero or less?`, "Check whether the result is more than zero or less.")
  },
  added_numerators_and_denominators: {
    why: {
      simpler: "The bottom number tells the size of the pieces. We don't add the sizes.",
      standard: "When you add fractions, the bottoms have to match first. Then you only add the tops.",
      deeper: "Halves and thirds are different-sized pieces. Cut them into pieces of the same size, then count how many you have."
    },
    next: look((f) => `For ${f}, find one bottom number that works for both.`, "Find one bottom number that works for both fractions.")
  },
  subtracted_numerators_and_denominators: {
    why: {
      simpler: "The bottom number tells the size of the pieces. We don't subtract the sizes.",
      standard: "When you subtract fractions, the bottoms have to match first. Then you only subtract the tops.",
      deeper: "You can only take away pieces of the same size. Rewrite both fractions with one bottom number first."
    },
    next: look((f) => `For ${f}, find one bottom number that works for both.`, "Find one bottom number that works for both fractions.")
  },
  numerators_not_rescaled: {
    why: {
      simpler: "The new bottom number is good. The top numbers have to change too.",
      standard: "You found a shared bottom number, but the tops did not change to match.",
      deeper: "Whatever you multiply the bottom by, multiply the top by the same number. That keeps the fraction the same size."
    },
    next: look((f) => `In ${f}, rewrite each fraction with the new bottom. What happens to each top?`, "Rewrite each top to match its new bottom.")
  },
  mixed_number_converted_wrong: {
    why: {
      simpler: "First count the pieces hiding in the whole number. Then add the extra ones.",
      standard: "To change a mixed number, multiply the whole number by the bottom, then add the top.",
      deeper: "Each whole is made of as many pieces as the bottom number says. Count those pieces, then add the ones already on top."
    },
    next: look((f) => `Turn ${f} into one fraction again.`, "Turn the mixed number into one fraction again.")
  },
  cross_multiplied: {
    why: {
      simpler: "To multiply fractions, go straight across.",
      standard: "Multiply top times top and bottom times bottom. Going corner to corner is for a different job.",
      deeper: "Half of a third is a smaller piece. Top times top counts pieces, and bottom times bottom gives their new size."
    },
    next: look((f) => `Multiply straight across in ${f}.`, "Multiply straight across: top with top, bottom with bottom.")
  },
  denominator_kept_when_multiplying: {
    why: {
      simpler: "The bottoms get multiplied too.",
      standard: "Keeping the bottom is for adding. When you multiply, the bottoms multiply too.",
      deeper: "Multiplying cuts pieces into smaller pieces, so the bottom number has to grow."
    },
    next: look((f) => `Try ${f} again and multiply the bottoms too.`, "Multiply the bottoms too.")
  },
  did_not_flip_when_dividing: {
    why: {
      simpler: "Dividing by a fraction? Flip the second one, then multiply.",
      standard: "To divide by a fraction, flip the second fraction and then multiply.",
      deeper: "Dividing by `1/2` asks how many halves fit. There are 2 in each whole, so it is the same as multiplying by 2."
    },
    next: look((f) => `In ${f}, flip the second fraction and multiply.`, "Flip the second fraction and multiply.")
  },
  flipped_the_wrong_fraction: {
    why: {
      simpler: "Flip the second fraction. The first one stays put.",
      standard: "Only the fraction you divide by gets flipped. The first one stays the same.",
      deeper: "You are asking how many of the second fraction fit in the first, so the second one is the one that flips."
    },
    next: look((f) => `In ${f}, keep the first fraction and flip the second.`, "Keep the first fraction and flip the second.")
  },
  not_every_term_multiplied: {
    why: {
      simpler: "If you multiply, everyone on both sides gets multiplied.",
      standard: "When you clear a fraction, every term on both sides gets multiplied.",
      deeper: "The two sides only stay equal if the whole of each side is multiplied. That means every single term."
    },
    next: look((f) => `Did ${f} get multiplied too?`, "Check that every term got multiplied.")
  },
  worked_left_to_right: {
    why: {
      simpler: "Times and divide go before plus and minus.",
      standard: "Do × and ÷ before + and −, even when they come later in the line.",
      deeper: "Multiplying is a shortcut for adding equal groups, so the groups have to be worked out before you add anything to them."
    },
    next: look((f) => `Look at ${f}. Which part goes first?`, "Find the × or ÷ and do that part first.")
  },
  unlike_terms_combined: {
    why: {
      simpler: "Letters go with letters. Plain numbers go with plain numbers.",
      standard: "A term with a letter and a plain number can't be joined into one term.",
      deeper: "`3x` is 3 of something you don't know yet, and `5` is just 5. Until you know the letter, they stay separate."
    },
    next: look((f) => `In ${f}, which terms are the same type?`, "Join only the terms that match.")
  },
  coefficients_multiplied: {
    why: {
      simpler: "Count them up. Don't multiply them.",
      standard: "To join matching terms, add the numbers in front. Don't multiply them.",
      deeper: "`2x + 3x` is 2 of something plus 3 more of it. That makes 5 of it."
    },
    next: look((f) => `Try ${f} again and add the numbers in front of the letter.`, "Add the numbers in front of the letter.")
  },
  variable_dropped: {
    why: {
      simpler: "The letter disappeared. It has to stay.",
      standard: "The letter got lost when the terms were joined.",
      deeper: "`2x + 3x` is 5 of the letter, not just 5. The letter is what you are counting."
    },
    next: look((f) => `Join the terms in ${f} again and keep the letter.`, "Join the terms again and keep the letter.")
  },
  term_moved_without_changing_sign: {
    why: {
      simpler: "To make a number go away, do the opposite of it to both sides.",
      standard: "A term can't just hop over the equals sign. You undo it by doing the opposite to both sides.",
      deeper: "If a side has `+ 5`, taking 5 from both sides keeps them equal. That is why the sign looks like it flips."
    },
    next: look((f) => `What is the opposite of ${f}? Do that to both sides.`, "Pick the opposite move and do it to both sides.")
  },
  operation_on_one_side_only: {
    why: {
      simpler: "An equation is like a seesaw. Do the same thing to both sides.",
      standard: "Only one side changed. The same move has to happen on both sides.",
      deeper: "The equals sign says both sides are the same amount. Change just one and that stops being true."
    },
    next: look((f) => `You took care of ${f} on one side. Now do it to the other side.`, "Do the same move to the other side.")
  },
  wrong_inverse_of_coefficient: {
    why: {
      simpler: "A number stuck to the letter means times. Undo it with divide.",
      standard: "The number in front of the letter is multiplying it, so you divide to undo it.",
      deeper: "Each move is undone by its opposite: adding by subtracting, and multiplying by dividing."
    },
    next: look((f) => `What could you divide by to turn ${f} into just the letter?`, "Divide both sides by the number in front of the letter.")
  },
  subtracted_the_coefficient: {
    why: {
      simpler: "A number stuck to the letter means times. Taking it away won't undo that.",
      standard: "The number in front of the letter is multiplying it, so subtracting won't remove it.",
      deeper: "Subtracting undoes adding. Here the letter is being multiplied, so its opposite is dividing."
    },
    next: look((f) => `What undoes the multiplying in ${f}?`, "Divide both sides instead of subtracting.")
  },
  divided_the_wrong_way: {
    why: {
      simpler: "You divided, which is right. The two numbers are in the wrong order.",
      standard: "Dividing was the right move, but the numbers are flipped.",
      deeper: "Divide the other side by the number in front of the letter, not the other way around."
    },
    next: look((f) => `Divide the other side by the number in front of the letter in ${f}.`, "Swap the order of that division.")
  },
  coefficient_dropped: {
    why: {
      simpler: "The number in front of the letter can't just vanish.",
      standard: "The number in front of the letter disappeared, but the other side did not change.",
      deeper: "`2x = 8` says two of them make 8. To know what one is, share the 8 between them."
    },
    next: look((f) => `Turn ${f} into just the letter by dividing both sides.`, "Divide both sides by the number in front of the letter.")
  },
  one_number_miscalculated: {
    why: {
      simpler: "Good idea, right move. One number came out wrong.",
      standard: "Your method is right. One number came out wrong.",
      deeper: "The step itself is a good one, so you don't need a new plan. Just redo the arithmetic."
    },
    next: look((f) => `Work out ${f} one more time.`, "Redo the adding and subtracting on that line.")
  },
  number_copied_wrong: {
    why: same("A number changed when it moved to the next line."),
    next: look((f) => `Compare it with ${f} on the line above.`, "Compare each number with the line above.")
  },
  rounded_answer: {
    why: {
      simpler: "That is really close, but it got rounded.",
      standard: "That is a rounded answer. It is close, but not exact.",
      deeper: "Some fractions never end as decimals, so a rounded decimal is always a tiny bit off. A fraction is exact."
    },
    next: () => "Write the exact answer as a fraction."
  },
  wrong_answer_steps_skipped: {
    why: same("That answer doesn't make both sides equal yet."),
    next: () => "Show me the step in between, and I'll find the spot with you."
  },
  unknown: {
    why: same("This line doesn't match the one above it any more."),
    next: () => "Go back one line and make just one small move."
  }
};

/** Every pattern the wording covers. A test compares this with the engine's own list. */
export const COVERED_PATTERNS: readonly string[] = Object.keys(SLIPS);

function slip(diagnosis: Diagnosis): SlipWords {
  return SLIPS[diagnosis.pattern] ?? SLIPS.unknown!;
}

export const slipWhy = (diagnosis: Diagnosis, level: Level): string => slip(diagnosis).why[level];
export const slipNext = (diagnosis: Diagnosis): string => slip(diagnosis).next(diagnosis.focus);

const CLOSE = ["So close.", "Ooh, almost.", "Good try. One little thing.", "Hang on, I spotted something.", "You're nearly there."];

export function slipOpener(diagnosis: Diagnosis, line: number, seed: string): string {
  const name = KIND_NAMES[diagnosis.kind];
  const where = `Line ${line}`;
  if (!name) return `${pick(CLOSE, seed)} ${where} is where it stops working.`;
  return diagnosis.match === "consistent"
    ? `${pick(CLOSE, seed)} ${where} looks like ${name}.`
    : `${pick(CLOSE, seed)} ${where} has ${name}.`;
}

const STEP_CHEERS = ["Yep, that works.", "Nice step.", "That checks out.", "Smooth move.", "Yes. Keep going."];
const DONE_CHEERS = ["Boom!", "You did it!", "Look at you go!", "That's the one!", "Nailed it!"];
export const cheerStep = (seed: string): string => pick(STEP_CHEERS, seed);
export const cheerDone = (seed: string): string => pick(DONE_CHEERS, seed);

export type HintWords = { think: string; name: string; because: ByLevel };

/** Two hints for a solving step, from a nudge to naming the move, and the reason the move is allowed. */
export function ruleWords(rule: RuleId, operand: string | null, variable: string): HintWords {
  const v = quote(variable);
  const op = operand ? quote(operand) : "that term";
  switch (rule) {
    case "distribute":
      return {
        think: "Start with the parentheses. What does the number in front do to each thing inside?",
        name: "Multiply everything inside the parentheses by the number in front.",
        because: {
          simpler: "The number in front goes to everyone inside.",
          standard: "The number in front multiplies every term inside.",
          deeper: "The parentheses are one group, so the number in front counts copies of the whole group."
        }
      };
    case "combine_like_terms":
      return {
        think: "Some terms on the same side can team up. Which ones match?",
        name: `Join the ${v} terms with each other. Then join the plain numbers.`,
        because: {
          simpler: `Put the ${v}'s together, then the plain numbers.`,
          standard: `The ${v} terms join each other, and the plain numbers join each other.`,
          deeper: `The ${v} terms count the same thing, so you can add how many there are. Plain numbers do the same.`
        }
      };
    case "simplify":
      return {
        think: "One side can be written in a shorter way. Can you spot it?",
        name: "Tidy up each side before you move anything across.",
        because: same("It is the same amount, written in a shorter way.")
      };
    case "clear_fractions":
      return {
        think: "Fractions go away if you multiply both sides by the right number. Which number?",
        name: `Multiply everything on both sides by ${op}.`,
        because: {
          simpler: "That makes the fractions go away, and both sides stay equal.",
          standard: "Multiplying both sides by the same number keeps them equal and clears the fractions.",
          deeper: `${op} is a number that every bottom divides into, so each fraction turns into a whole number.`
        }
      };
    case "swap_sides":
      return {
        think: `The ${v} is on the right side. Does it matter which side it sits on?`,
        name: "You can flip the whole equation around. Both sides are still equal.",
        because: same("Equal is equal, whichever side you read first.")
      };
    case "add_both_sides":
      return {
        think: `We want ${v} on its own. What could you add to both sides to clear something out?`,
        name: `Add ${op} to both sides.`,
        because: {
          simpler: `That clears the ${op}. Do it to both sides so they stay equal.`,
          standard: "Adding undoes subtracting, and doing it to both sides keeps them equal.",
          deeper: `Adding ${op} makes zero on one side, which clears it. The other side gets the same so nothing tips over.`
        }
      };
    case "subtract_both_sides":
      return {
        think: `We want ${v} on its own. What could you take away from both sides to clear something out?`,
        name: `Subtract ${op} from both sides.`,
        because: {
          simpler: `That clears the ${op}. Do it to both sides so they stay equal.`,
          standard: "Subtracting undoes adding, and doing it to both sides keeps them equal.",
          deeper: `Taking away ${op} leaves zero on one side, which clears it. The other side gets the same so nothing tips over.`
        }
      };
    case "multiply_both_sides":
      return {
        think: `Something is dividing the ${v}. What undoes dividing?`,
        name: `Multiply both sides by ${op}.`,
        because: {
          simpler: `${v} is being divided. Times undoes that.`,
          standard: "Multiplying undoes dividing, and doing it to both sides keeps them equal.",
          deeper: `Multiplying by ${op} leaves exactly one ${v}, and the other side gets the same move.`
        }
      };
    case "divide_both_sides":
      return {
        think: `There is a number stuck to the ${v}. What undoes multiplying?`,
        name: `Divide both sides by ${op}.`,
        because: {
          simpler: `${op} is multiplying ${v}. Dividing undoes that.`,
          standard: "Dividing undoes multiplying, and doing it to both sides keeps them equal.",
          deeper: `Dividing by ${op} leaves exactly one ${v}, and the other side gets shared the same way.`
        }
      };
  }
}

/** Hints for one arithmetic step. `only` is true when it is the last operation left. */
export function arithmeticWords(step: ArithmeticStep, only: boolean): HintWords {
  const focus = quote(step.focus);
  const shared = step.focus.includes("/") ? step.rewritten?.match(/\/(\d+)\b/)?.[1] : undefined;
  if (shared) {
    return {
      think: "Look at the bottom numbers. Are the pieces the same size?",
      name: `Rewrite both fractions so the bottom number is ${shared}.`,
      because: {
        simpler: "Pieces have to be the same size before you count them.",
        standard: "Fractions need the same bottom number before you add or subtract.",
        deeper: "The bottom number is the size of each piece. Same size first, then you can count pieces."
      }
    };
  }
  const isFraction = step.focus.includes("/");
  const straight: HintWords = {
    think: isFraction && step.operation === "divide"
      ? "Dividing by a fraction has a trick. What happens to the second fraction?"
      : isFraction && step.operation === "multiply"
        ? "For multiplying fractions, which way do you go: straight across or corner to corner?"
        : `What is ${focus} asking you to do?`,
    name: isFraction && step.operation === "divide"
      ? "Flip the second fraction, then multiply."
      : isFraction && step.operation === "multiply"
        ? "Multiply top with top, and bottom with bottom."
        : `Work out ${focus}.`,
    because: { ...same("That part can be worked out into one number."), simpler: "Only one thing left to work out." }
  };
  if (only) return straight;
  return {
    think: "Which part goes first? Parentheses, then × and ÷, then + and −.",
    name: `Do ${focus} first.`,
    because: {
      simpler: step.before.includes(`(${step.focus})`) ? "Parentheses always go first." : /multiply|divide/.test(step.operation) ? "Times and divide go before plus and minus." : "Same kind left? Go left to right.",
      standard: "Parentheses go first, then × and ÷, then + and −.",
      deeper: "Everyone uses the same order, so everyone gets the same answer from the same line."
    }
  };
}

export function goalWords(kind: "equation" | "arithmetic" | "simplify", variable: string | null, level: Level): string {
  if (kind === "equation") {
    const v = quote(variable ?? "x");
    if (level === "simpler") return `${v} is a mystery number. Get it all by itself.`;
    if (level === "deeper") return `Find the number that makes both sides equal. Get ${v} alone by doing the same thing to both sides.`;
    return `Get ${v} all by itself on one side. Whatever you do to one side, do to the other.`;
  }
  if (kind === "simplify") return "Write it in the shortest way you can. Join the terms that match.";
  return level === "simpler" ? "Work it out one small piece at a time." : "Work it out one piece at a time, in the right order.";
}

const CANT: Partial<Record<UnsupportedReason, string>> = {
  exponent: "powers like squares",
  root: "square roots",
  inequality: "problems with < or >",
  percent: "percent problems",
  absolute_value: "absolute value",
  function: "functions like sin or log",
  irrational_constant: "problems with π",
  multiple_variables: "problems with two different letters",
  multiple_equals: "lines with more than one equals sign",
  no_variable: "number sentences with no letter to solve for"
};

export function cannotCheck(reason: UnsupportedReason): string {
  return CANT[reason] ?? "this type of problem";
}

/** What the engine really can check, so "I can't" always comes with what I can. */
export const CAN_CHECK = "I can check equations with one letter, like `3x + 5 = 20`, and number problems like `1/2 + 1/3`.";

/** What to double-check on a page that OCR read from a picture. Null for typed pages. */
export function readingCare({ picture, doubts = [] }: { picture?: boolean; doubts?: string[] }): string | null {
  if (!picture) return null;
  if (!doubts.length) return "I read it from a picture, so check each number and sign.";
  const marks = doubts.map((mark) => `\`${mark}\``);
  if (marks.length > 2) return "Some of it was hard to see.";
  return `The ${marks.join(" and the ")} ${marks.length > 1 ? "were" : "was"} hard to see.`;
}

export const AMBIGUOUS_WORDS: Record<AmbiguityReason, string> = {
  division_scope: "I'm not sure what the fraction bar covers.",
  power_or_product: "That small number could be a power, or it could be times.",
  times_or_variable: "That `x` could be a letter, or it could mean times.",
  mixed_number_spacing: "That could be a whole number with a fraction, or one big fraction.",
  leading_dash: "That dash could be a minus sign, or just a bullet.",
  letter_or_digit: "One mark could be a letter or a number."
};

/** Finds the same idea in the student's own pages. `keyword` narrows the search, `find` picks the sentence. */
export type InMaterial = { keyword: string; find: RegExp };
type Term = InMaterial & { test: RegExp; meaning: string };

/** Math words a student may ask about. */
const TERMS: Term[] = [
  { keyword: "distribut", test: /\bdistribut\w*/i, find: /\bdistribut\w+[^\n]*\b(multiply|every|each|parenthes)/i, meaning: "Distributing means the number outside the parentheses multiplies every term inside." },
  { keyword: "like term", test: /\blike terms?\b/i, find: /\blike terms\b[^\n]*\b(same|variable|combine)/i, meaning: "Like terms are the same type: `2x` and `5x` match, and so do `4` and `9`. You can join them." },
  { keyword: "coefficient", test: /\bcoefficients?\b/i, find: /\bcoefficients?\b[^\n]*\b(is|are|means)\b/i, meaning: "A coefficient is the number stuck to a letter. In `3x`, it is 3." },
  { keyword: "variable", test: /\b(variables?|what(?:'s| is) (?:the )?x)\b/i, find: /\bvariables?\b[^\n]*\b(is|are|means|stands)\b/i, meaning: "A variable is a letter that stands for a number you don't know yet." },
  { keyword: "denominator", test: /\bdenominators?\b/i, find: /\bdenominators?\b[^\n]*\b(is|are|same|need|bottom)\b/i, meaning: "The denominator is the bottom number. It tells how many equal pieces make one whole." },
  { keyword: "numerator", test: /\bnumerators?\b/i, find: /\bnumerators?\b[^\n]*\b(is|are|top)\b/i, meaning: "The numerator is the top number. It tells how many pieces you have." },
  { keyword: "inverse", test: /\b(inverse|opposite)\b/i, find: /\binverse\b[^\n]*\b(is|are|undo\w*|opposite)\b/i, meaning: "An inverse move undoes another one. Subtracting undoes adding, and dividing undoes multiplying." },
  { keyword: "mixed number", test: /\bmixed numbers?\b/i, find: /\bmixed numbers?\b[^\n]*\b(is|are|whole)\b/i, meaning: "A mixed number is a whole number with a fraction, like `2 1/3`." },
  { keyword: "both sides", test: /\b(both sides|balanced?)\b/i, find: /\bboth sides\b/i, meaning: "An equation is like a seesaw. Do the same thing to both sides and it stays level." },
  { keyword: "equation", test: /\bequations?\b/i, find: /\bequations?\b[^\n]*\b(is|are|means)\b/i, meaning: "An equation says two sides are equal. Solving it means finding the number that makes that true." }
];

export function explainTerm(question: string): { meaning: string; inMaterial: InMaterial } | null {
  const term = TERMS.find((entry) => entry.test.test(question));
  return term ? { meaning: term.meaning, inMaterial: { keyword: term.keyword, find: term.find } } : null;
}

const inMaterial = (keyword: string): InMaterial => {
  const { find } = TERMS.find((term) => term.keyword === keyword)!;
  return { keyword, find };
};

/** Where the student's own pages would teach the rule behind a mistake. */
export const RULE_IN_MATERIAL: Partial<Record<ErrorKind, InMaterial>> = {
  distribution: inMaterial("distribut"),
  combining_like_terms: inMaterial("like term"),
  fraction_operation: inMaterial("denominator"),
  inverse_operation: inMaterial("both sides")
};
