# Automove decisions v22

The public `Game.suggestMove` API produced these 54 observations under Node.js
26.14.0 with `performance.now()` fixed at zero. Each suggestion left the source
FEN intact. Preview and replay agreed on the inputs and events, and both
production builds reached the same resulting FEN.

The first 13 inputs keep the order, FEN and provenance of v21. All 39 decisions
changed. In these positions every mode now opens with the Angel step
`l10,4;l9,4`. The search values central protection early, considers complete
turns and replies, and checks routes to each pool for a win this turn.

The last five inputs add positions where the modes can choose different plans.
They are the first five starts in the seeded order of
[`compare-automove.mjs`](../../../scripts/compare-automove.mjs). The game numbers
are one-based lines in [complete games v1](../../complete-games/v1/README.md).
Replay the indicated number of complete turns from the recorded variant.

| Game | Turns | Fast             | Normal           | Pro              |
| ---: | ----: | ---------------- | ---------------- | ---------------- |
|  450 |     3 | `l1,6;l2,5`      | `l1,6;l2,5`      | `l1,6;l2,5`      |
|   24 |     7 | `l2,5;l3,6`      | `l3,9;l4,8`      | `l3,9;l4,10`     |
|  321 |     6 | `l8,5;l7,4`      | `l7,7;l8,5;l7,4` | `l8,5;l7,4`      |
| 1305 |     2 | `l7,7;l5,5;l6,4` | `l7,7;l5,5;l6,4` | `l7,7;l5,5;l6,4` |
|  293 |     8 | `l10,3;l9,3`     | `l10,3;l9,3`     | `l10,3;l9,3`     |

The baseline was `09891432ace38bd759053b72214ad07f3e0b4e52`. The bundle hashes
in the manifest use the comparison runner's snapshot format, which embeds the
shared rules module in the entry point. See the
[paired comparison](../../../docs/automove-strength.md) for playing strength.
Keep this payload immutable and record future revisions in a new directory.
