# Studigo Design System — Personal Learning Device (V2)

> **Foundation, independent of aesthetic direction:** [Foundational UX and web-design principles](ux/FOUNDATIONAL_UX_PRINCIPLES.md) are required on every surface and viewport. Unity, balance, hierarchy, contrast, emphasis, scale, repetition and relevant Laws of UX apply **even if colors, animation, art or brand expression change**. They are the structural foundation, not a mood board. Accessibility, privacy and grounded learning-state integrity are non-negotiable. [Reconciled asset inventory](../design/README.md) distinguishes shipped work from prototype branches.

> **Official wordmark (approved 2026-10-17):** `apps/web/public/brand/studigo-official-wordmark.svg`. The wordmark uses orange **STUDI** and flame, teal **GO**, with its distinctive rounded lettering. This is a transparent traced-vector cleanup of the owner-supplied image, not the original editable design file. Reuse `StudigoWordmark` for public, auth, and signed-in branding; do not substitute typed text or use the companion illustration as the wordmark. Keep the independent orange dragon mascot for companion interactions and small-space identity.

> **Official visual source of truth:** [Studigo Official Brand Board](brand/STUDIGO_OFFICIAL_BRAND_BOARD.png), approved 2026-10-14. This document supplies the detailed implementation rules and token definitions. Keep both aligned when visual direction changes.

> Supersedes **WebForge V1** ("living study field guide"). V1's product rules —
> product before marketing, tangible citations, spatial mastery, a subordinate
> companion, recognizable provider sign-in — carry forward unchanged. Its
> paper-and-ink *look* is retired. See [What changed from V1](#what-changed-from-v1).

## Thesis

Studigo is a **personal learning device**.

Picture the translucent, colorful consumer technology of 1998–2004 — molded
shells you chose by color, pocket companions with a tiny persistent character,
glossy tactile controls, TV brands that could change shape and stay themselves —
continuing to evolve for twenty-five years, and then being disciplined by modern
product design: ruthless hierarchy, large product presentation, generous space,
excellent type, purposeful motion.

It should read **colorful before nostalgic, modern before retro, useful before
decorative**. No single reference should be recognizable; none of their
trademarks, characters, layouts or branded shapes are used.

Design from roughly age 14 outward: an 8-year-old should think *"this looks fun
and I know what to press"*; an 18-year-old should think *"this looks cool"* and
never *"this is for little kids."*

### The distinction to protect

**Colorful Apple, not Apple with a few colorful buttons.** Color is part of the
product architecture — Study Rooms, modes, materials, states, navigation,
motion and marketing — the way shell color was the physical identity of the
object, not a trim applied to it. If a change turns color back into accents on
a gray app, it is moving in the wrong direction.

## Research basis

These are the inputs the system was derived from. They are reasons, not
assets to copy: no trademarks, product imagery, characters, layouts or branded
shapes are used.

| Reference | What it contributes to Studigo |
| --- | --- |
| 1999 iMac lineup (Strawberry, Lime, Blueberry, Tangerine, Grape) | Color chosen like any personal consumer good; color as identity; neutral surroundings let the object's color lead |
| 2000 iMac colors (Indigo, Ruby, Sage, Snow, Graphite) and the 2001 patterned editions | The era was not restrained; it also had quieter "serious" colors — Snow and Graphite. Hence the Snow canvas and a Graphite room shell |
| iBook clamshell (Blueberry, Tangerine; later Key Lime, Indigo, Graphite) | Translucent shell, integrated handle, friendly but not a toy, sold to students without looking "educational" — the hero device's shell and handle |
| Early Aqua-era interfaces | Depth, gloss, translucent layers, controls that look touchable — reinterpreted as restrained gloss on keys, never literal |
| Game Boy Color (Berry, Grape, Kiwi, Dandelion, Teal, translucent purple) | One product, many personalities through shell color; memorable color names; neutral/dark structure around saturated color — the room shells and palette names |
| Tamagotchi (positioned for ages 8+) | A tiny persistent character, clear state, compact information, approachable controls — the companion in its screen |
| Neopets | A product can feel like a place with destinations; activities are visually differentiated — each mode has its own color |
| Nickelodeon, historic and its modern redesign | A flexible identity that can change shape and stay itself; the modern version kept the legacy DNA and added cleaner geometry, dimensionality, contemporary type and complementary color pairs — the transformation strategy for this whole system, and Coach's tangerine + berry pair |
| Cartoon Network | A rigid underlying system with saturated modules and high contrast that works for young children and older viewers alike |
| dELiA*s (roughly ages 10–24) | Personality and confidence against lots of white space; youthful without talking down — the Snow-heavy marketing page |
| Limited Too (ages 7–14 stores) | Color as environment, clean architecture, vivid lighting, interactive stations, products shown like treasures — experience design, not just a logo; the color-field sections |
| Current Apple interface guidance | Hierarchy, consistency, color used for meaning, adequate contrast, never color alone for state |
| Usability research on children vs. teenagers | Teens are goal-oriented and expect things to be easy; younger children need extra clarity, navigation and legibility — one legible system designed from ~14 outward |

## Principles

1. **Neutral room, concentrated color.** Snow and ink carry structure. Color is
   concentrated in the product: shells, keys, mode identity, state. Never spread
   every color evenly across a page.
2. **Color is identity and navigation.** Every study mode has a named color;
   every Study Room has a shell color. Color helps you know where you are and
   remember what you did there.
3. **Every material has a reason.** A surface looks deliberately manufactured
   from one material (below). No random blurred rectangles.
4. **Reading surfaces stay calm.** Explanations, answers and documents sit on
   plain white with ink text. Translucency and gloss are for navigation,
   controls and special surfaces — never under long-form text.
5. **Never color alone.** Correct/incorrect, confidence, status and priority
   always have text or shape as well as color.
6. **The product is the hero.** On the marketing site the interface itself is
   presented as the desirable object.

## Color

### Neutrals

| Token | Value | Role |
| --- | --- | --- |
| `--snow` | `#F7F8FB` | App and marketing canvas |
| `--snow-2` | `#EEF1F6` | Recessed wells, secondary fills |
| `--snow-3` | `#E3E7EF` | Deeper wells, inactive fills |
| `--white` | `#FFFFFF` | Reading surfaces, keys |
| `--ink` | `#141B2D` | Primary text, neutral primary key |
| `--ink-2` | `#39435A` | Body text |
| `--muted` | `#5D6780` | Labels, hints (AA on white, snow and snow-2) |
| `--graphite` / `--graphite-2` | `#1D2433` / `#2B3346` | Dark "screen" surfaces, student bubbles, Practice test |

### Shell colors

Each color has a **base** (fills, shells, glows), an **-ink** (text on white,
WCAG AA), a **-soft** tint (selected wells), and a **key** shade when it is a
filled control carrying text.

| Name | Base | -ink | -soft | Text on a filled key |
| --- | --- | --- | --- | --- |
| Blueberry | `#3C7CFF` | `#1D5BDB` | `#E7EFFF` | white on `#2B69F0` |
| Grape | `#7A5AF0` | `#5A3BD0` | `#EFEBFE` | white |
| Berry | `#F0457A` | `#C01D52` | `#FFE8EF` | white on `#D42D63` |
| Tangerine | `#FF8A3D` | `#B24A0A` | `#FFEFE2` | ink |
| Kiwi | `#93D93F` | `#3A7010` | `#EEF9DF` | ink |
| Dandelion | `#FFD23F` | `#7A5800` | `#FFF6D4` | ink |
| Teal | `#1FC3B6` | `#09756D` | `#DDF6F3` | ink |
| Indigo | `#4A55C8` | `#3440A8` | `#E8EAFB` | white |

#### Why these values differ from the starting palette

The brief's starting values were deliberately tuned; restore them only with a
reason, and re-check contrast if you do.

| Name | Starting value | Shipped | Reason |
| --- | --- | --- | --- |
| Snow | `#F8F9FC` | `#F7F8FB` | Effectively identical; one step more separation from white surfaces |
| Ink | `#172033` | `#141B2D` | Slightly deeper for body text contrast on tinted wells |
| Blueberry | `#4887FF` | `#3C7CFF` | More saturated at shell scale; key shade `#2B69F0` for white text (AA) |
| Grape | `#7657E8` | `#7A5AF0` | Brighter in translucent shells; white text still AA |
| Berry | `#F04F7C` | `#F0457A` | Slightly richer; key shade `#D42D63` for white text (AA) |
| Tangerine | `#FF853D` | `#FF8A3D` | Matched to the companion's orange |
| Kiwi | `#A9E84A` | `#93D93F` | Deeper so progress fills and meters read on white and on graphite |
| Dandelion | `#FFD84A` | `#FFD23F` | Slightly warmer so it doesn't wash out as a fill on Snow |
| Teal | `#32CFC3` | `#1FC3B6` | Deeper for the citation color and the full-bleed Sources field |
| Indigo | `#4450BE` | `#4A55C8` | Lifted slightly to sit beside Blueberry without going muddy |

Tangerine is also the companion's own color (the orange scholar), which is why
it belongs to Coach.

### Mode colors

Set with `data-tone="<mode id>"`; the workspace root carries the current mode,
so the whole room re-tints (the `--tone` custom property is registered with
`@property` so the change animates).

| Mode | Color | Why |
| --- | --- | --- |
| Learn | Teal inside Coach (`.coachChat[data-chat-mode="learn"]`); Blueberry in the older `data-tone="learn"` map | Learn is "your material speaking", so its chat, chips, composer and skill list run teal and the Coach / Learn switch reads as two voices |
| Ask, Materials | Teal | "Your material speaking" — the source color; citations are teal everywhere |
| Coach, Cram | Tangerine (Coach pairs it with Berry) | The companion's color; warmth and energy. Coach's whole-mode surfaces run tangerine → berry (`--tone-2`) |
| Quiz | Dandelion | Attention, a focused challenge |
| Flashcards | Grape | The collectible, physical deck |
| Practice test | Graphite | The serious full rehearsal |
| Mastery | Kiwi | Growth, earned progress |
| Weak areas | Berry | What needs you next |
| Study plan | Indigo | Steady, time-based structure |

State colors are separate from mode colors: **kiwi = strong/correct**,
**dandelion = learning/needs work**, **berry = wrong/blind spot/destructive**,
**teal = grounded in your sources**, **tangerine-ink = not in your sources**.

### Room shells

Every Study Room is shown in one of Blueberry, Tangerine, Grape, Kiwi, Berry,
Teal or Graphite, derived deterministically from the room id
(`lib/room-shell.ts`). It is cosmetic — it never encodes state and needs no
schema. It appears as a glossy "gem" in the rail and topbar, as the molded
shell of the room card, and as the **bezel the Study Room opens inside**
(`.roomDevice[data-shell]`).

Two colors, two jobs: the **shell** (outer frame) says *which room you are in*;
the **tone** (inside, on the screen) says *which mode you are using*. The shell
never changes inside a room; the tone changes with every mode.

## Materials

| Material | Look | Used for |
| --- | --- | --- |
| **Matte white** | White, hairline edge, top edge highlight, soft lift | All reading surfaces, cards, answers, documents |
| **Recessed well** | Snow-2, inner shadow | Inputs' context, progress tracks, examples, meters, the Socratic check |
| **Molded key** | Solid color, subtle top gloss, darker bottom lip, presses down 1px | Primary actions, send, confidence and rating keys |
| **Translucent polycarbonate** | Tinted gradient, bright top highlight, colored inner depth, colored cast shadow | Room cards, the hero device shell, score cards |
| **Frosted plastic** | Blurred translucent white | Navigation only: topbar, marketing nav, mobile rail |
| **Dark screen** | Graphite with a faint colored glow | Readouts: mastery ring, cram timer, practice-test score, student bubbles |
| **Clear tray** | Translucent white over a color field | The source bay on the marketing page |

Tokens: `--edge`, `--recess`, `--gloss`, `--gloss-key`, `--lift-1/2/3`.

The guide preview (`.guideReading`) is a matte white reading surface. It uses semantic headings, generous spacing, and `overflow-wrap: anywhere` so long terms and source links wrap at a compact width. Source links open the stored block. Rendering the preview does not generate text.

## Geometry

- Radii: `8 · 12 · 16 · 22 · 30 · 40`. Nest concentrically (inner = outer − padding).
- Keys are **chunky rounded rectangles** (14–17px radius, 44–58px tall).
- Pills only where the object is semantically a chip: source-type chips, topic
  chips, tags, the shell picker.
- The mode dial is a **segmented control** (groups) above **mode keys** with a
  colored keycap glyph. Glyphs come from `components/mode-glyph.tsx` — one
  stroke weight, one grid, always paired with a text label.
- Circular physical references: the readiness ring, the companion's screen
  bezel, the concentric dial on the marketing CTA.

## Typography

| Role | Face | Notes |
| --- | --- | --- |
| Display | **Bricolage Grotesque** (700–800, optical size axis) | Headlines, room titles, card faces, big numbers. Personality lives here. Tracking −0.03 to −0.035em. |
| UI / body | **Figtree** (400–800) | Everything you read and press. Geometric, friendly, very legible; not childish, not enterprise. |
| Readout | **JetBrains Mono** (500–600) | Page numbers, citation markers, counts, timers, percentages in tiles — the "device readout" voice. Use sparingly. |

Fonts are self-hosted through `next/font/google` in `app/layout.tsx` (a remote
CSS `@import` is dropped by the build pipeline and was never loading).
Small labels are uppercase, 0.7rem, 700, +0.08em — the printing on a device.

## Motion

Motion communicates state or character. One choreographed load sequence beats
many unrelated animations.

- **Marketing load:** on a visitor's first view in a tab, a short intro: the
  companion's screen wakes, he leaps in, waves, and jumps into the phone. It can
  be skipped, is not shown with reduced motion, and switches itself off if the
  page script never starts. Then headline lines rise in sequence and the phone
  lifts. Shell-color changes crossfade.
- **Scroll:** sections rise as they enter; the Modes section pins one device
  while the room changes mode and color. The companion follows down the page
  (see The companion). All of it is progressive enhancement: without script the
  page is simply visible.
- **Workspace:** the room re-tints over 0.5s when the mode changes; each mode's
  content enters with a 6px rise. Keys press down.
- **Flashcards:** a real 3D flip.
- **Companion:** "thinking" breathes the bezel; "celebrate" lands once.
- **`prefers-reduced-motion`:** animations, delays and transitions are removed;
  the flashcard swaps faces without rotation; nothing waits on motion to appear.

## The companion

The canonical companion is the orange scholar with a cream belly, green vest,
crayon/writing tail and small flame. Preserve the asset library in
`docs/brand/mascot/` and `apps/web/public/mascot/`. Do not replace it.

The world around it is what changed: the companion now **lives in a small screen
set into a bezel of the current tone** — the device it inhabits. The cream of
the source art becomes the screen material, so it reads as intended rather than
as a pasted square.

He is one character with three places, and he is only ever in one of them:

- **His seat**: the round header avatar (`StudigoMascot` in its `mark` crop),
  28–40px. Every page has it.
- **His window**: waist-up, 116×138px by default, in a corner of every page of
  the room unless the learner sends him to his seat. The window rig renders the
  character at about 75% of the previous in-frame scale so his whole face has a
  safe margin. His nose, eyes, cheeks/snout and head features must never be
  accidentally cropped in the default resting pose. Transparent arms, frills,
  shoulders or other body parts may deliberately break the top/side bezel while
  the foreground sill and controls remain above them. It stands beside the work:
  the message field moves aside for him, a row of chips scrolls behind him, he
  takes another corner rather than sit on a control, and he disappears while a
  sheet or menu is open. While the page scrolls he stays exactly where he is
  and turns see-through; he does not move. The learner can drag him to a corner,
  resize him from 75% to 200% (a corner handle with a mouse, a pinch on touch,
  or the slider in his menu; the size is saved for the device), or send him to
  his seat (a small tab at the edge calls him back). While he is out, the seat
  shows empty. His name on the sill is a key that opens his menu: it carries a
  caret, lifts under the pointer, presses in, and stays lit while the menu is
  open.
- **His stage**: the full figure in a cream screen with a sill, on Home, in
  first-run setup and on the sign-in pages.

His reactions follow real events and nothing else: a graded answer, a rated
card, a finished set, a reply being written, typing in a field, a tap or a
stroke. **Speech is off by default.** It is a per-room switch in Room Settings
(and in his menu), saved in the browser like the room's color. His lines are
short and follow the plain-punctuation rule.

`StudigoMascot` still draws the seat and the small identity marks, with the
states `welcome`, `explain`, `thinking`, `sources` and `celebrate`. Completion
and empty states use the full figure as a still at 96px or less
(`StudigoFigure`). The figure is never cropped except in the circular `mark`
and the window. No mascot-led readiness, no reward economy, no streaks, and he
never changes mastery: the companion code makes no network calls at all, and a
unit test keeps it that way.

Code: decisions with no DOM in `lib/companion-logic.ts` (reusable by the iOS
app), the window in `components/companion/engine.ts` and `companion.tsx`, the
stage in `components/companion/stage.tsx`, one set of sprites in
`public/mascot/companion/`. Setting `NEXT_PUBLIC_STUDIGO_COMPANION=off` ships
the room without his window.

**The marketing page is the exception, on purpose.** There the companion is the
product being shown, so he appears full body: in the intro, loose on the page at
up to ~170px (he leaves the demo phone when you scroll, reacts to the section
you are reading, follows the cursor, takes the other corner when he would cover
what you are reading, and lands beside the last button), and waist-up in his
window inside the demo phone. He still never changes mastery and there is still
no reward economy. What the page shows is what the app does; keep it that way.
The history is in [`COMPANION_PARITY_PLAN.md`](COMPANION_PARITY_PLAN.md).

Use it for: greeting, thinking, explanation, source retrieval, encouragement,
meaningful success, and empty states.

## The Sky Isles (the child's side, `STUDIGO_PLAY_FIRST`)

William, 2026-12-24: "It should be closer in design and DNA to a video game character and gaming experience than a learning app." And on the art: "go for an Spyro the dragon + Sonic the Hedgehog art style so it is unique and distinct."

Everything a child sees follows this section when the flag is on. The rest of this document still rules the marketing page, sign-in, the grown-ups area and the app with the flag off. Where they disagree about the child's side, this section wins, including on age: this world is made for 8 to 13.

**Mood.** Bright, fast, cheeky. It rules out: calm dashboards, school stationery, pastel nursery art, neon-on-black.

**World.** Studigo lives on a floating island at dusk. His island is Home. Every class is an island of its own. Every topic is a stone pad on that island's trail. Questions happen through the portal, with no app around them. A child is always somewhere, never on a page.

**Layout.** William: "Just use spacing, essential text, quadrants, and alignment to show the viewer what's important." So: no divider strips, zigzags or rules between things. One thing is biggest. Several facts become equal blocks on a two-by-two grid with shared edges. Every word has to earn its place. Progress is said, "2 of 5", not drawn. The zigzag stays only where it is part of a painted thing, such as a cliff or an item's pattern.

**Color.** Night `#1f1147`, dusk `#4a2c80`, plum `#34195c`, cream `#fff6e3`, stone `#eccfa0`, ember `#ff8b3a`, gold `#ffc83d`, gem `#19cdb6`, clay `#c8512a`. Ember is the one thing to do now. Gem is done. Gold is "not yet", never red. Tokens are on `.play` in `components/play/play.css`.

**Type.** The same two families. Bricolage Grotesque at 800 for anything Studigo says and every key. Figtree for reading. Nothing under 15 px for a child, and no labels in small capitals.

**Surfaces.** `pTablet` (cream, plum outline) for reading. `pName` (plum plate) for names. Text never sits on bare art.

**Keys.** One button, `PlayKey`: thick, with a lip that sinks. One slanted key on a screen, for the one thing to do now. Everything else is quiet.

**Fewer choices.** One question at a time, no setup before play, six or fewer things to tap on a play screen. If a choice can wait or be guessed well, do not ask it.

**Motion.** Big moments move: arriving, winning, landing. A pop or a bounce, under half a second. Nothing loops beside text a child is reading. All of it stops for reduced motion.

**Sound.** Made in the browser from one five-note scale (`lib/play-sound.ts`). Quiet, one tap to mute, remembered on the device. A miss gets two soft notes, never a buzzer.

**Results.** Every quiz and lesson ends on one screen (`components/play/results.tsx`). The plate lands, the banner drops, the right answers are counted up, and then up to four blocks arrive one at a time: what they have got right by themselves, what they won, what comes next. A new gem comes after them, is gold, and is loud. Something that turned up on the wall of finds comes last of all, on cream, because nobody saw it coming. Each part has its own sound. One tap shows everything at once, and so does reduced motion. What was won is worked out in `lib/results.ts` by comparing the saved evidence before and after the round, so the screen can never claim more than was proved. If the server does not answer in time it shows the score and claims nothing. No invented points, no percentage, nothing about speed.

**Finds.** Eight things turn up on the wall of his island when something real happens: a question that got the child is beaten on another day, a topic is still known a week later, a lucky guess turns into knowing (`components/play/finds.tsx`, words in `lib/finds.ts`, rules in `packages/learning/src/finds.ts`). They are a surprise, so nothing on the way says how close one is. A dark alcove gives a clue, never a counter. Each comes from the first time a thing happened, so a later slip takes nothing away. None is chance, a streak, speed, or time spent. Home shows them small in the same eight alcoves.

**Talking with him.** Ask Studigo is a conversation in a game, not a chat log (`components/play/coach-play.tsx`). One exchange is on the screen: what the child said in a gem bubble beside him, his answer on the tablet he stands on. The question he is waiting on is the largest thing there and stays through hints and tries. His offer is the one slanted key, up to three quiet keys sit under it, and a question with its own answers is tapped. The keys arrive when he has finished talking. Older talk is behind Earlier.

**Working a problem.** A lesson on a page of math has a board (`components/play/math-lesson-play.tsx`). The math and the move go on the board, the reason goes in Studigo's bubble. The board keeps its size, so the key stays under the thumb from the first step to the last. A wrong line is crossed out with a slanted stroke, because a straight one through math reads as a minus.

**A practice test.** The gate at the end of a class map opens it (`components/play/test-play.tsx`). It stands on the quiz's layout, so a child who has done a quiz already knows it. The difference is that Studigo keeps quiet: no hints, no sure or guess, and nothing right or wrong until it is handed in. Next is the one slanted key once there is an answer. Before that the key is quiet and says Skip for now. Every answer is saved as it is given, so leaving is safe and coming back picks up at the first open question. At the end he says how many are open, and one key goes back to just those. After the results it goes over only what got away, then opens a lesson on the topic that got away most. Coming back to a test with misses, the main key goes over them, and a new test is the quiet choice. No clock, and no score as a percentage.

**Items are skeletons plus skins.** William: "make as many skeletons and skins as you can... That way the items can have exponentially more permutations without needing redraws of items." Each item is drawn once in three marker colors (red main, green trim, blue details). `lib/skins.ts` repaints it with a palette, a pattern and a finish. A new look is a line of data. Never draw the same item twice in another color. 32 skeletons, 20 palettes, 14 patterns and 7 finishes make 62,720 items today. On screen now: the gems on the class map, and his goggles. Things Studigo wears are solid 3D objects on his body, never pictures laid over him, so a piece is only offered once it has been fitted to him (`scripts/character/fit.py`).

**The closet.** The inside of his tower (`components/play/closet.tsx`, rules in `lib/closet.ts`). He stands on the round stone and has a thing on the moment it is tapped: nothing to confirm, and he keeps it on every screen. The first gem brings the goggles. After that each gem opens a color, each topic still known on another day opens a pattern, and each find opens a material. Only what is open is on the shelf, plus one dashed round that says how the next one comes. Nothing is for sale, nothing is chance, and nothing opened ever closes.

**Words.** Studigo speaks. He is confident, funny and on the child's side. He never scolds, hurries, guilts, compares or mentions days away. Plain words, one line.

**Never on the child's side.** A price, an upsell, a streak, a percentage, a countdown, a red cross, a locked topic, a random prize, a comparison with other children.

**Art.** Everything in `public/play` was generated for Studigo with prompts that name no other game (see `docs/program/SPEND_LOG.md`). Take qualities from games we admire, never their characters, places, shapes, sounds or names.

## Surfaces

### Marketing (`app/page.tsx`, `app/home.css`)

The "pocket device" direction: the product shown as an object you want to own,
with its details listed like a spec sheet. In this order: intro → floating
frosted nav → **hero** (a phone running the interactive demo from
`public/demo/`, a spec table with a working room-color picker) → the five-step
loop as keys → **Meet Studigo** (the cursor-following portrait) → **Modes** (one
pinned device, four modes) → **Sources** teal color field (priority as
cartridges in a tray) → **Mastery** with a graphite readout → **Receipts**
(answer, ticket, the cited page) → **For the grown-ups** (what it does and does
not do, each line restating a rule in `PRODUCT.md`) → questions → Tangerine
closing field. All example progress is labeled illustrative.

Styles are scoped under `.home`. Behavior is one client component,
`components/home/home-motion.tsx`, driving server-rendered markup. "Sign in"
goes to `/app` (signed-out visitors are sent to the sign-in page and then on to
the app); "Start studying for free" goes to `/signup`.

### Study Room

- **Device bezel**: the whole workspace sits in a 10px (6px on phones) frame of
  the room's shell color, with a rounded "screen" inside it.
- **Topbar** (frosted): room gem, crumb, title; sources-ready chip, Download
  study guide, settings.
- **Mode dial**: groups as a segmented control; modes as keys with a colored
  keycap. The dial area is tinted by the current mode.
- **Reading surfaces** are matte white. Teal citation **tickets** (numbered
  stub + document + mono page + open arrow) open the learner's original file.
- **Materials**: the upload dropzone is a **media bay** with a slot that lights
  when a file is dragged over; documents are **cartridges** whose colored spine
  says the source type (study guide = tangerine, handouts = blueberry,
  worksheets = dandelion, slides = grape, notes = kiwi, textbook = teal).
  Each has a text status (Ready / Reading / Queued / Needs attention).
- **Ask/Coach**: graphite student bubbles, white answers with a teal
  "from your materials" or tangerine "not in your materials" label. The docked
  Coach/Learn messenger adopts the mobile bar at every width: circular Clear,
  flexible capsule input, optional speech key, Send, all aligned in one 44px
  row with 8px dock padding. Speech/Send retain the approved 14px key radius;
  empty Send remains visible so typing does not shift the field. Tight layouts
  place the companion above the bar rather than shrinking the writing space.
- **Quiz / Practice test**: one native radio group on a matte white stage, shared through `AnswerChoices`; answers are keys with letter caps and visible focus. Arrow keys change the selection; choosing does not submit a full test. Quiz confidence retains the existing legacy submit behavior when the foundation flag is off;
  activity position is shown by `ActivityProgress`, separately from earned learning evidence;
  confidence keys carry a 1–3 bar meter; after grading, choices say
  "✓ Correct answer" / "✕ Your answer" in text.
- **Flashcards**: a card with a deck beneath it and a real flip.
- **Progress**: a dark topic-coverage readout (practiced topics / current topics), stat wells, calibration, next practice and a topic tile map. Canonical stage labels are evidence, not percentages; legacy practice scores are labeled. Graded answer counts exclude self-rated flashcards. “Where these numbers come from” explains the persisted sources.
- **Plan**: Today opens first; later days are native disclosures. Marking an action done records plan bookkeeping only. Start opens the existing learning activity.

### Authentication

Calm and minimal: form on snow, beside the same tangerine closing field as the
homepage with Studigo on his stage and three promises, so homepage, sign-in and
app read as one product. **Provider buttons keep the provider's look** —
no Studigo color, gloss or novelty shadow; name and logo obvious; full width on
phones. Launch order: Google, Apple, Microsoft, then email under a divider.

### Loading, empty and error states

- `app/app/loading.tsx`: the companion thinking and a sweeping key-color bar.
- `app/app/error.tsx`: says nothing saved was lost; Try again / All rooms.
- Every mode's empty state pairs the companion with one clear next action.
- First run (no rooms) is a guided setup led by Studigo on his stage: name the
  room and its test date, pick its color, meet him. It asks for nothing else.
  The room then opens on Materials, where the real upload is.
- Home (with rooms) leads with his stage, the room whose test is nearest, and
  one "next up" card. Its line and its progress count come from the room's real
  state (`lib/home-next.ts`), or it says there is nothing to report.

## Responsive

- **Desktop:** frosted rail + workspace.
- **Tablet:** rail remains; multi-column sections collapse to one.
- **Phone:** the rail becomes a frosted top bar with a scrolling room strip; the
  mode dial fits without sideways scrolling (segmented groups on one row, mode
  keys as equal columns with the icon above the label); marketing floats
  reposition inside the device; shell-picker names collapse to swatches
  (accessible names kept).
- **Lessons on a phone:** Learn shows the cursor label (Lesson 2 of 6), the
  lesson, and Clear, Next, and wrapping citations. Those controls stay at least
  44px with safe-area padding and are not clipped when the thread is empty.
  Focus names the mode and the topic. The companion, at either size, stays off
  the composer and that action row. One scope picker remains; Coach stays practice.

## Accessibility

- Text pairs meet WCAG AA (see the table above; filled blueberry/berry keys use
  a darker key shade for white text).
- Visible `:focus-visible` ring in the current tone's ink everywhere.
- Radio groups (shell picker) and tabs (mode showcase) support arrow keys with
  roving tabindex.
- Decorative product mock-ups are exposed as a single labeled image.

## Guardrails

Avoid: generic AI purple gradients, generic glassmorphism, Web3 gloss, beige
minimalism, corporate education dashboards, classroom clip art, notebook-paper
UI, maximalist Y2K chrome, cyberpunk, vaporwave, retro OS parody, CRT
scanlines, pixel fonts as primary type, copied brands, a mascot on every
screen, meaningless gradients, badge clutter, endless identical card grids.

Colorful is not chaotic. Minimal is not colorless. Premium is not beige.
Youthful is not childish.

Implementation rules carried from V1: no framework migration for visual work;
preserve backend/API/auth contracts; validate rendered responsiveness,
accessibility and build health on every major pass.

## What changed from V1

| V1 (WebForge, field guide) | V2 (Personal Learning Device) | Why |
| --- | --- | --- |
| Warm paper `#F4EFE4` with a 32px grid | Snow `#F7F8FB`, no texture | Paper read as "school"; snow lets color lead |
| Fraunces serif + Nunito Sans | Bricolage Grotesque + Figtree + JetBrains Mono | Consumer technology, not an editorial field guide |
| Hard offset "print" shadows, square corners | Soft lift, edge highlights, molded rounded keys | Tactile, not paper cut-outs |
| Moss / volt / lavender / coral / sun | Eight named shell colors with ink/soft/key variants | Color as identity and navigation |
| One lime active state for everything | A color per mode, a shell per room | Places you can recognize |
| Mascot on a paper square | Mascot in a screen with a tone bezel | The companion lives in the device |

Kept from V1: product before marketing, tangible citations, spatial mastery,
the companion used sparingly and truthfully, recognizable provider sign-in,
motion only for state or character.
