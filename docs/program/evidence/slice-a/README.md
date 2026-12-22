# Coach teaches math from uploaded material: evidence

[Run 51055094499](https://github.com/WGLewis0721/Studigo-ai/actions/runs/51055094499) of `scripts/program/slice-a-evidence.mjs` at `9182b1d`, in both versions of Coach: **99 of 99 checks** with the two-call Coach that is live today ([report.json](report.json)) and **94 of 94** with the one-call Coach ([report-one-call-coach.json](report-one-call-coach.json)). The screens are from the first.

**What is real:** the app, a local Supabase, the upload and reading of the worksheet, and Studigo's math engine, which decides everything about the math.
**What is not:** the worksheet is synthetic, and a small open model stands in for the live one. The "before" replies below come from that small model, so a live model would word them better. The "after" replies about the math are Studigo's own words, so they are what a student would see.

The student uploads `synthetic-linear-equations-worksheet.pdf` and asks for help with problem 3, `2(x − 3) + 4 = 3x/2 − 1`.

| Moment | Before | After |
|---|---|---|
| "Can you help me with problem 3?" | "What is the first step in solving a multi-step linear equation?" ([screen](before-coach-390.webp)) | "I found problem 3 on synthetic-linear-equations-worksheet.pdf, page 1. Did I read it right?" ([screen](coach-1-confirm-390.webp)) |
| Types `2x − 3 + 4 = 3x/2 − 1`, a distributing slip | "The learner's response is missing the first step in solving a multi-step linear equation. The correct answer is to get x" | "Line 1 has a distributing slip. The number outside the parentheses multiplies every term inside, not just the first one. Go back to 2(x − 3) and multiply each part inside." ([screen](coach-3-slip-390.webp)) |
| Fixes it and finishes | Not compared | Every line is checked. "x = 2 is right. Put 2 back in and both sides make 2." ([screen](coach-4-solved-390.webp)) |
| "One more like it" | Not compared | A new problem of the same kind, marked "Made by Studigo", with an answer the engine has already proved ([screen](coach-5-related-390.webp)) |
| `x² = 9` | Not compared | "I can't check powers like squares yet, so I won't guess at this one." ([screen](unsupported-390.webp)) |

| Coaching choice | What the same slip gets | What is saved |
|---|---|---|
| Coach me | The slip, its kind and one thing to do | Right, with help |
| Show me | The next step worked out ([screen](show-1-slip-390.webp)), and the whole answer if asked ([screen](show-2-answer-390.webp)) | Answer shown. It never counts as the student's own work. |
| Challenge me | "Line 1 has a distributing slip. Can you find it and fix that line?" ([screen](challenge-1-slip-390.webp)) | A miss, then right after a hint |
| Solved with no help at all | | Right, alone |

The run also reloads the page right after the first reply and again in the middle of a problem. Both times the chat and the problem are still there (#298).

## Limits
- Whole numbers, fractions, decimals, order of operations and equations with one letter. Anything else gets a plain "I can't check that yet".
- Not tried on a real iPhone or iPad, or in Safari.
