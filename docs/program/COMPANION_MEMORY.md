# What Studigo remembers

The student may be a child. So the rule is: he remembers little, the student can see all of it, and he never pretends.

## What he keeps

| What | Where it is | Who can read it |
|---|---|---|
| A name or nickname, up to 20 letters | The student's own account (`user_metadata.studigo`) | The student. **Never a model** |
| Up to three things they like, from a fixed list of twelve | The same place | The student. Coach's model gets the words, so an example can be about space |
| Whether he talks in speech bubbles | The same place | The student |
| What they did last in each room | Nowhere new. Worked out from saved answers and the open lesson each time | The student |
| How they like to be coached | The room, as before. A new room copies the last one | The student |

Everything is on one page, `/app/memory`, linked from Home and from every room's settings. In the game view the same page is "About me", from the smile on his island, and a parent has a link to it in the grown-up area.

## What he does not keep

- Anything from a chat. Nothing is picked up, summarized or stored from what a student types.
- Contact details. A name with digits, an `@` or a web address is refused, and there is no box for anything else.
- How long a student was away. After a week, "On Monday" becomes "Last time".

## How he talks about it

- Every sentence about the past comes from `recallLines`, a fixed set of lines filled in with a topic and a day. A model never writes one.
- He says what happened, including "got a bit slippery", and what to do next. He does not say he missed them, was waiting or was lonely.
- "What do you remember about me?" in a chat is answered with those same fixed lines. The question and the answer are not saved and do not go to a model.
- Coach's model is told that Studigo is a cartoon study buddy and not a person, that it remembers nothing outside this chat, and to send a student who is hurt or in danger to a trusted grown-up. That last part is an instruction to a model, not a safeguard. A check that runs before the model is still to be built.

- On his island he says the name and any good news from an earlier day once a day, and only when nothing is more pressing. A slip is never what he opens with.

## Forgetting

- "Forget what I told you" clears the name, the likes and the speech bubbles on every device.
- Deleting a room deletes its answers, so he forgets what happened there.
- Deleting the account deletes all of it.

## For the native app

Use `GET`, `PATCH` and `DELETE /api/companion/memory` with the student's token. The words, the list of likes and the checks are in `packages/learning/src/companion-memory.ts`, which has no web code in it.
