# The reward ledger: contract for the learning app, the companion, the games and the native app

One ledger holds everything a student has earned. One row says what Studigo has on. No app keeps its own copy.

Status: the learning app writes and reads it, behind `STUDIGO_REWARDS`. The games do not use it yet. This page is what they build against.

## The rules

1. **Only proof earns.** A row is written because a student showed something: got a topic right alone, still knew it another day, used it somewhere new, or beat something in a game that needed the learning. Time, taps, streaks, coming back and wrong answers earn nothing.
2. **The server decides.** An app says "look again". It never says "this was won".
3. **Earned is earned.** Rows are added and never changed or removed. A stamp on Progress can slip, because it says what is true today. The prize it won stays.
4. **Once each.** The same win reported ten times is one row.
5. **Nothing is sold and nothing is random.** Each prize says exactly how to win it.
6. **No private text.** Evidence holds ids and counts. Never a topic title, an answer, a file name or a chat.

## What is stored

`public.reward_ledger`, one row for each win:

| Column | Meaning |
|---|---|
| `owner_id` | The student |
| `kind` | `achievement` (what was shown) or `item` (what it won) |
| `key` | What it is. The primary key is `owner_id, kind, key`, which is what makes a repeat harmless |
| `source` | The app that proved it: `learn`, or `play-<game>` |
| `evidence` | Ids that show why, at most 2,000 characters |
| `earned_at`, `recorded_at` | When it was shown, and when it was written |

`public.companion_appearance`, one row for each student: `wearing` maps a place to an item, such as `{"head": "goggles"}`, and `revealed` lists the prizes the student has been shown. The places are `eyes`, `head`, `neck`, `body` and `tail`, the same as `CosmeticSlot` in the character interface (`docs/animation/RUNTIME_DECISION.md`). A database trigger refuses any item that is not in that student's ledger.

A signed-in student can read their own rows. Only the server's service role can add them. No role can change or delete a ledger row. Deleting the account deletes both.

## Keys

| Key | Means | Written by |
|---|---|---|
| `learn:own:<topic id>` | Got this topic right with no help | The learning app |
| `learn:still:<topic id>` | Still knew it after a night away | The learning app |
| `learn:somewhere:<topic id>` | Used it on a kind of question they had not seen | The learning app |
| `play:<game>:<win>` | A win in a game, such as `play:moon-keep:first-keep` | Reserved for the games |
| `goggles`, `reader`, `explorer`, `headphones`, `visor`, `sash`, `beret` | Prizes, with `kind = 'item'` | The rule that grants them |

A key never changes its meaning. A prize that has been given out is never renamed or removed.

Which wins earn which prize is in `packages/learning/src/rewards.ts`. It has no web or database code, so the native app and the games can use it as it is.

## How an app uses it

All calls use the student's own Supabase session.

| Call | Does |
|---|---|
| `GET /api/rewards` | Returns `{ items, wearing, toReveal }`: every prize with `owned`, `how`, `have` and `need`, what he has on, and which prizes still need their moment |
| `POST /api/rewards` with `{ roomId }` | "Look at this room again." The server reads the saved answers, adds anything newly shown, and returns the same shape. Any other field is ignored |
| `PATCH /api/rewards` with `{ wearing }` | Puts on one prize, or `null` for nothing. `409` if it is not theirs |
| `PATCH /api/rewards` with `{ revealed: [ids] }` | The student has seen these, so no other app announces them again |

To show a win: when `toReveal` is not empty, wait for a pause, show it once, then send `revealed`. Never interrupt a question.

To dress the character, turn `wearing` into `cosmetics` on the character interface. Send the `achievement` event only after the ledger has the row, with the ledger key as its `id`.

## Adding a game

A game must not write to these tables. When the first game is ready:

1. Its result goes to a new server route that checks the result itself. A score sent by a browser is not proof.
2. That route writes `play:<game>:<win>` with `source = 'play-<game>'`, using the same insert that does nothing on a repeat.
3. New prizes go in `rewards.ts` with their own rule. A game prize must not be a quicker way to a prize that is for learning.
4. The game reads `GET /api/rewards` at the start and dresses its Studigo from it.

## Known limits

- The drawings show one item at a time, so the app sends one. The table already holds one for each place.
- If a student deletes a room and uploads the same file again, its topics get new ids and can be earned again. It still takes real answers. A rule that compares topics by content can come later without changing any row.
- `learn:somewhere` can only be earned with Coach today.
