# Animation track status

Updated in every pull request on this track. Read this first when resuming.

Related: [reconciliation](RECONCILIATION.md), [runtime decision](RUNTIME_DECISION.md), [spend log](SPEND_LOG.md).

## Current step

Step 3 of 5: the face gate. No full-body production starts until it passes.

| Step | State |
|---|---|
| 1. Reconcile every source | Done, 2026-12-22 |
| 2. Decide the runtime | Done, 2026-12-22 |
| 3. Pass the face gate | In progress |
| 4. Body, reactions, speech, cosmetics, web integration | Waiting for the gate |
| 5. Harvest from #268 and #164, then close them | Waiting for replacements to merge |

## Decisions

| Date | Decision | Reason |
|---|---|---|
| 2026-12-22 | V1 frames named in the reconciliation are the identity reference. `support.webp` stands in for concern. | The film has no concerned moment, and that drawing is already approved and live. |
| 2026-12-22 | One 3D character (Blender to glTF), one shared behaviour package, thin adapters per platform. Rive is not used. | [RUNTIME_DECISION.md](RUNTIME_DECISION.md) |
| 2026-12-22 | Build the face on the arms-free Meshy mesh made on 2026-11-21, not on the mesh under the local facial rig. | It is the closest likeness to the film, it already has a body skeleton, and it is paid for. The facial rig's lessons carry over, its mesh does not. |
| 2026-12-22 | Gate clips are rendered by the runtime that ships, not by Blender. | The evidence then shows what a student would see. |
| 2026-12-22 | The WebP companion stays as the fallback. | It covers devices without WebGL and the flag-off state. |

## Blockers

None that stop the current step.

## Waiting on William

- **Generation credit.** Higgsfield has 0.8 credits left, Magnific is on its free plan with 0 credits, and the Kie key on this machine is rejected (401). Work continues with local tools. A new base mesh or new reference film would need one of these.
