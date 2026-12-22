# Smarter practice: evidence

[Run 51049398167](https://github.com/WGLewis0721/Studigo-ai/actions/runs/51049398167) of `scripts/program/slice-e-practice-evidence.mjs` at `c35e358`: **94 of 94 checks passed**. Every check and answer is in [report.json](report.json).

**What is real:** the app, a local Supabase, and every calculation, answer and worked step. The script checks each answer again with plain arithmetic.
**What is not:** the files are synthetic. The topic list and the questions about ideas were written by hand, one of them with a wrong answer key on purpose. "The next day" is made by moving the saved answers back a day.

| | Before | After |
|---|---|---|
| A question with a wrong key, "What is 1/2 + 1/3?" = 2/5 | Reaches the student, who is marked wrong for 5/6 ([screen](before-wrong-key-390.webp)) | Never gets in |
| Math on the worksheet | Questions about words | Mostly calculations like the ones on the page ([screen](question-390.webp)) |
| A half-typed answer | Not compared | Handed back ([screen](unreadable-390.webp)) |
| A miss | Not compared | Shows every step ([screen](missed-390.webp)), then returns the next day with new numbers ([screen](comeback-390.webp)) |
| Getting it right the second time | Not compared | "You missed it yesterday. Not today!" ([screen](comeback-won-390.webp)) |

After this run, Studigo's figure moved from its own row to the corner of the feedback card, so the explanation starts higher on a phone.
