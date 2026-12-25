# Program feature flags

Merging to `main` deploys production, and the program run cannot change production environment variables. Every learner-facing slice therefore ships behind a flag that is off in production until William turns it on.

## Rule

A program flag is on when either of these holds:

- its environment variable is exactly `1`
- the code is not running in Vercel production (`VERCEL_ENV` is anything other than `production`), which covers local development and previews

Setting the variable to `0` turns a flag off everywhere, including locally.

## To turn a slice on in production

In the Vercel project `studigo-ai`, add the variable below with value `1` for the Production target, then redeploy. Flags that the browser reads need the `NEXT_PUBLIC_` name as well.

## Registry

| Flag | Slice | Controls | Added in |
|---|---|---|---|
| `STUDIGO_MATH_COACH` | A | Coach works through arithmetic and one-variable linear equations with `packages/math`: it confirms the problem, checks each line and names the first slip. Off: math goes to the general Coach, as before. Server only. No migration | The slice A Coach PR |
| `STUDIGO_OWN_QUESTIONS` | A | When a student opens Coach with a question of their own, Coach answers it from their pages first, then offers a question on that topic. If the pages do not cover it he says so. Nothing about it is recorded as evidence. In Coach and Learn, when no page is a sure match for the question, the closest few are read before he says it is not there. Off: the first message always opens one of Coach's questions, whatever the student asked. Server only. No migration | The Coach answers PR |
| `STUDIGO_TRY_AGAIN` | A | When a student misses a Coach question he gives a clue, then a clearer one, and only then the answer, on the same count as the Hint button. A clue that uses a giveaway word is written again once. A miss after the answer was told lets the question go and offers another. Each clue is saved as help and the answer as shown, so a right answer after either never counts as done alone. Off: the first miss is corrected in full, and the same question is asked again. Server only. No migration | `fix/kinder-misses` |
| `STUDIGO_DOCUMENT_MATH` | B | Uploads keep fractions, powers, problem numbers and worksheet tables readable, and the page reader marks characters it is unsure of. Off: files are read as before. It applies when a file is read, so files uploaded earlier change only when they are read again. Server only. No migration | The slice B PR |
| `STUDIGO_GUIDED_JOURNEY` | C | Guided Learn runs through a whole guide: the server picks the page each lesson teaches from, finished topics are remembered, a student comes back to the exact question, and covered topics carry into Practice. Off: one lesson at a time, as before. Server only. No migration: finished topics and the saved question are read from the receipts the lesson already writes | The slice C PR |
| `STUDIGO_SMART_PRACTICE` | E | Quizzes bring back questions a student missed or guessed, at least a day later. New questions go to the topics that need them most. Calculation questions, their answers and their steps come from `packages/math`, and a model question with a wrong math answer is thrown out. Practice tests use the same math questions. Off: every quiz question comes from the model, and nothing comes back. Server only. No migration | The slice E practice PR |
| `STUDIGO_LEARNER_PROFILE` | E | Every place that ranks or names a topic reads one profile, worked out from saved answers each time: right with help, right alone, still known after a night away, and used somewhere new. Progress shows the last three as stamps. Off: Progress, Home, the plan, Weak areas and quizzes use the older practice score. Server only. No migration | The learner profile PR |
| `STUDIGO_COMPANION_3D` | Animation | Studigo is the 3D character: a card beside the page on wide screens, a band above the question on phones and tablets, his small window elsewhere, and full body on Home. In the game view (`STUDIGO_PLAY_FIRST`) one Studigo stands on every screen, reacts to each saved answer and talks when sound is on. Off, on a device that can't draw him, or with data saving on: the drawings, as before. The page passes it down, so it needs no `NEXT_PUBLIC_` name. No migration | The animation PR |
| `STUDIGO_COMPANION_MEMORY` | E | Studigo greets a student by the name they gave him, says where they left off, and has one page that lists everything he remembers, with a way to change or wipe it. What a student likes can color Coach's examples. New rooms start with the way they last chose to be taught. Off: Home is as before, and nothing is read or written. The "where they left off" part needs `STUDIGO_LEARNER_PROFILE`. Server only. No migration | The companion memory PR |
| `STUDIGO_GROWN_UPS` | E | A grown-up area at `/app/grown-ups`, behind a simple multiplication check. It shows each class's report from saved answers (done alone, still known, slipped, only with help, not started), one suggestion for tonight, and a study plan on chosen days and minutes that reads the same profile. A pack of the class's own facts, terms and questions can be printed, or saved on the device and opened at `/pack` with no internet. Off: both pages and the pack route are not found. Server only. No migration | `feat/grown-ups` |
| `STUDIGO_PLAY_FIRST` | E | The child's side of the app is a game world: Home is Studigo's island, a class is a trail of topics, and questions fill the screen with nothing around them. Ask Studigo is a talk with him, one exchange at a time, on the same saved Coach chat. The gate at the end of the trail is a practice test, on the same saved tests. Off: Home, Study Rooms and quizzes look as before. In a class with no teacher's guide, the student's own pages add its topics; a guide added later takes over and keeps what was practiced. The same answers are saved either way. Server only. No migration | `feat/play-first`. Needs `STUDIGO_GROWN_UPS` too: signing out and the account live there |
| `STUDIGO_LEARNING_LOOP` | E | One rule picks the next step on every screen: fix what the student was sure and wrong about, then what a stuck topic is built on, then memory checks, then whatever was practiced longest ago. New quiz questions get easier or harder with the student. Off: the order comes from the profile alone and every quiz has the same mix. Server only. Needs `STUDIGO_LEARNER_PROFILE`. No migration | The learning loop PR |
