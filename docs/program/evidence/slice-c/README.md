# Guided Learn, first topic to last: evidence

[Run 51047041669](https://github.com/WGLewis0721/Studigo-ai/actions/runs/51047041669) of `scripts/program/slice-c-evidence.mjs` at `1e2f69b`: **96 of 96 checks passed**. Every check and answer is in [report.json](report.json).

**What is real:** the app, a local Supabase, the passages, lesson questions, order, saved place and results.
**What is not:** the study guide is synthetic. The topic list, the "Explain it to me" text and the practice questions were written by hand.

| Step | What happened |
|---|---|
| Before | A reload lost the question. The student left "the legislative branch" and came back to "the judicial branch" |
| Five topics, in the guide's order | Each lesson teaches from its own page ([screen](lesson-reading-390.webp)). No question repeats inside a lesson |
| A miss | Shows the line from the guide ([screen](question-miss-390.webp)) |
| Pause, reload, sign out and in, second device | The same question each time ([screen](paused-390.webp)) |
| A topic the guide barely covers | Says so and moves on, with no made-up questions ([screen](thin-topic-390.webp)) |
| The last topic | "You finished all 5 topics!" and one step into practice on exactly those topics ([screen](guide-done-390.webp)) |
| Scores | Unchanged by lessons. The first practice answer is the first thing recorded |

**Known gap:** one right practice answer sets the old mastery number to 66. The learner profile replaces that number.
