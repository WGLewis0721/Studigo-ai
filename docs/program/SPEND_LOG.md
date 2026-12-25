# Program spend log

Every paid call made during the program run: generation services and model calls through Vercel AI Gateway. Keys are read from environment variables and never committed.

| Date | Service | Model | Purpose | Prompt summary | Cost or credits | Resulting asset |
|---|---|---|---|---|---|---|
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Home, first idea | Hollow-tree hideout at dusk | 268 credits | Not used |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Finds, first idea | Eight treasures, soft realistic style | 268 credits | Not used |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Home, wide | A floating island plaza at dusk: portal, wall with eight alcoves, tower | 268 credits | `apps/web/public/play/home-wide.webp` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Finds | Eight chunky treasures on a sheet | 268 credits | `apps/web/public/play/finds/` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Home, tall | The same place for a phone | 510 credits | `apps/web/public/play/home-tall.webp` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Class islands | Eight small islands, one landmark each | 510 credits | `apps/web/public/play/islands/` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Topic pads | Six stone pads: asleep, awake, won, kept, slipped, gate | 510 credits | `apps/web/public/play/pads/` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Sky | The same sky with nothing in it | 510 credits | `apps/web/public/play/sky.webp` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Item skeletons | Eight props painted only in red, green and blue | 268 credits | `apps/web/public/play/bases/` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Gem skeletons | Eight gem cuts painted only in red, green and blue | 268 credits | `apps/web/public/play/bases/` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Wearable skeletons | Eight things to wear, same three marker colors | 268 credits | `apps/web/public/play/bases/` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Island skeletons | Eight things for an island, same three marker colors | 268 credits | `apps/web/public/play/bases/` |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Results plate | An ornate gold nameplate with teal gems and a blank plum center | 268 credits | `apps/web/public/play/results/plate.webp` |
| 2026-12-24 | Vercel AI Gateway (William's account) | `gpt-4.1-mini`, `text-embedding-3-small` | Local testing with the real model: one made-up science page read, mapped, quizzed and coached four times, and about 130 short answers to tune how Coach answers a student's own question | Questions a child would type about four short made-up pages | Not shown by the gateway to this session. About 170 short calls. See the AI Gateway page in Vercel | None |
| 2026-12-24 | Vercel AI Gateway (William's account) | `gpt-4.1-mini`, `text-embedding-3-small` | Tuning what Coach says after a miss, and trying the talk screen | About 400 short replies to made-up wrong answers on two short made-up pages, and three short chats | Not shown per call on this route | none |
| 2026-12-24 | Vercel AI Gateway (William's account) | `gpt-4.1-mini` | Measuring whether Coach takes a joke for a wrong answer. Two changes were tried and neither was kept | About 800 short replies to made-up jokes and wrong guesses on three short made-up pages | Not shown per call on this route | none |
| 2026-12-24 | Vercel AI Gateway (William's account) | `gpt-4.1-mini`, `text-embedding-3-small` | Comparing how quiz questions explain themselves, before and after a change, and one whole practice test | 76 sets of five questions on short made-up pages, eight tests of six or ten on a local test class, and 16 local test pages filed again | Not shown per call on this route | none |
| 2026-12-24 | ElevenLabs | gpt-image-2.5-sunburst | Finds, the alcove | One carved stone alcove with a teal gem and a warm light | 190 credits | `apps/web/public/play/finds/alcove.webp` |
| 2026-12-25 | ElevenLabs | gpt-image-2.5-sunburst | Closet, inside the tower | A round stone dressing room with a tall mirror, lanterns and an empty round stage | 268 credits | `apps/web/public/play/tower.webp` |
| 2026-12-24 | Vercel AI Gateway (William's account) | `gpt-4.1-mini`, `text-embedding-3-small` | Comparing how quiz questions explain themselves, before and after a change, and one whole practice test | 76 sets of five questions on short made-up pages, eight tests of six or ten on a local test class, and 16 local test pages filed again | Not shown per call on this route | none |

## Running total

4,910 ElevenLabs credits.
