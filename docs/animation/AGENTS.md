# Studigo's animation

This workspace turns one 3D model into a living companion. What leaves it is a tested character that the web app, the iPhone and iPad app and the games all draw.

## Where things live

| Folder | What it holds |
|---|---|
| [CONTEXT.md](CONTEXT.md) | The eight stages, their state, and where the code is |
| `stages/` | The work, in order. A stage folder appears when the stage opens |
| [performances/](performances/_index.md) | One folder for each thing he can do: a face, a gesture, an idle habit |
| `_shared/` | Rules that hold for every stage |
| `_templates/` | Copy one of these to start a new performance |
| `log/` | [Decisions](log/decisions.md), [spending](log/spend.md), [what waits for William](log/waiting-on-william.md) |
| `_tools/` | `links.py` checks every link and input. `index.py` writes `performances/_index.md` |
| `_archive/` | Replaced work. Read it only to learn why something was dropped |

## Which rule file answers what

| Question | File |
|---|---|
| What is this for, and when is it done? | [goals](_shared/goals.md) |
| Does this look like him? | [identity](_shared/identity.md) |
| How does he behave? | [personality](_shared/personality.md) |
| How should this move, and how fast? | [motion](_shared/motion.md) |
| What must he never do? | [boundaries](_shared/boundaries.md) |
| How is a face or movement scored? | [rubric](_shared/rubric.md) |
| What does he look like in the app? | [in-app look](_shared/in-app-look.md) |
| What do apps and games call? | [runtime](_shared/runtime.md) |

## Route by what just happened

| If | Go to |
|---|---|
| You are starting cold | [CONTEXT.md](CONTEXT.md), then the first stage that has not passed |
| You are changing one face or movement | Its folder in [performances/](performances/_index.md) |
| He can do something new | Copy `_templates/performance/CONTEXT.md` into `performances/<name>/`, then run `python -I docs/animation/_tools/index.py performances` |
| A stage passed its check | Open the next one in [CONTEXT.md](CONTEXT.md) |
| You made a real choice | Add a line to [decisions](log/decisions.md) |

## The one rule

Nothing moves to the next stage until the last one's check passes. A passing build is not a check. Someone has to look at him.
