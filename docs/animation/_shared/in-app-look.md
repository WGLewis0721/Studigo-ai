# How he looks in the app

William, 2026-12-24, sending the floating dock film: "How the animation should look in the app when done."

![Six moments from the floating dock film](images/in-app-look.jpg)

## Keep from the film

- A cream card with a grip at the top left, minimize and close at the top right, his picture, and, when Coach has a hint, a "Need a hint?" row under it.
- On a desktop the card is about a fifth of the screen wide: roughly 290 by 380 px on a 1440 px screen. He is big enough that his face can be read from the question.
- He is seen from the waist up, in front of a warm, softly blurred study room: bookshelf, lamp, plant. The tail and flame show behind his shoulder.
- The room is still. He is the only thing that moves.

## What he does in it

| Moment | He |
|---|---|
| Nothing is happening | Faces the student, breathes, blinks |
| The pointer comes near | Turns head and eyes to it, ear fins sweeping back |
| The card is dragged | Looks where it is going, leans against the pull, then settles as it stops |
| It is dropped by a question | Looks down at the question, gives it a sly look, shuts his eyes to think |
| He is ready to help | Open smile and a wave |

## How it is built

| Screen | Where he is |
|---|---|
| 1240 px and wider | The card, in a column of its own. The page moves over for it, on whichever side the student drops him |
| Narrower, in a lesson or practice | A band in the page, above the work |
| Narrower, anywhere else | His small window, where it covers nothing, or tucked at the edge |
| Home and first setup | His whole body, on a stage |

The numbers are in `apps/web/lib/companion-logic.ts` (`cardSize`), and the framing for each is in `apps/web/components/companion/live.ts` (`SHOTS`). His drawings stand in until he has loaded, and stay wherever he can't be drawn.

## Do not copy

- **Covering the work.** In the film the card sits on top of the student's message. In the app it covers no control and no question. On phones he sits in a band in the page above the question ([runtime](runtime.md#the-in-page-question-place)).
- **"Level 5, 420 XP."** Growth comes from what a student has shown they know, never from points.
- **A hint that is always there.** In the film the row never goes away. Using it counts as help.
