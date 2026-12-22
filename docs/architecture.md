# Architecture

This is the maintainer contract for the source tree, automove behavior, and
immutable test data.

## Dependency direction

The package publishes two ESM entry points that share `dist/rules-core.js`.
`mons-rules/rules` exports the rules API and has no runtime dependency on
automove. The default `mons-rules` game extends the rules-only class with
`suggestMove`. The shared module preserves class identity and private fields
across imports. Each entry's `fromFen` and `previousTurn` preserve its own game
class.
CLI programs exercise the engine without depending on the public façade.

```text
entrypoints -> api -> automove -> engine
                  \------------> engine
cli ---------------------------> engine
```

`api/types.ts` is the shared leaf used to preserve public and internal enum and
value identity. Engine and automove code may depend on that leaf, but neither
may depend on the API façade. Internal modules import implementations directly;
only the published entry points and the deliberate API-type identity boundaries
reexport another module.

The engine has five directed areas:

```text
game -> rules -> board -> model
  \----> codec ----^       ^
  \----> board ------------/
```

- `model` owns domain values, copying, equality, and stable keys.
- `board` owns geometry, variant configuration, and storage.
- `rules` owns legality, counters, and event application.
- `codec` translates between canonical serialized and in-memory values.
- `game` owns orchestration, staged input, history, and query caches.

`engine/model/domain.ts` has one type-only geometry dependency for the shared
location shape. The architecture test enforces all other engine direction,
acyclic imports, a flat automove directory, direct-import rules, a 12,000-line
total limit and an 800-line per-module ceiling. Modules
over the preferred 600-line limit must have a current cohesion reason in that
test.

## Rules and previews

Empty and single-input previews use the live engine's read-only queries.
A takeback preview validates the previous FEN without copying or changing
history. Multi-input previews apply events on an isolated game so they include
turn changes, scoring and other resulting events. The results are detached
before reaching the caller. Play and takeback invalidate cached queries.

Board storage shares encoded rows with its live read-only view. Each write
invalidates the affected row. Forks own separate caches. The codec builds a
table of the 216 immutable item values on first use. The compressed rules
runner loads each independent transition without history and still checks
both the output and final FEN. Match resolution starts without snapshots
and saves the move strings it reads in play order. On the first takeback
it replays those strings, including the takeback, with snapshots enabled.
Each submitted move is read at most once. Replay stops at the first invalid
input or winner without inspecting later moves. The complete-game runner
detects takebacks during its existing input validation pass.
History verification still reconstructs the full tracking log.

## Automove

Automove is one flat packed-search implementation:

| Modules                                               | Responsibility                                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------- |
| `allocation`, `board`, `state`                        | Allocation failures, packed board values, position copying, mutation and hashing |
| `bridge`                                              | Lossless conversion between engine state, packed moves, and public inputs        |
| `moves`, `move-cache`, `ordering`                     | Complete-move generation, per-search move lists and deterministic ordering       |
| `evaluation-weights`, `mana-evaluation`, `evaluation` | Validated weights, reusable mana features, attack data, and position scoring     |
| `search-tuning`, `transposition`, `search`            | Search limits, bounded caches, iterative deepening, and selective PVS/negamax    |
| `pool-finishes`, `turn-search`                        | Routes to individual pools, complete turns, replies, and follow-ups              |
| `selector`                                            | Public preference profiles, deadlines, and optional searcher reuse               |
| `suggestion`                                          | Source-pure application checks and deterministic legal fallback                  |

The public profiles are fixed:

| Preference | Wall-clock budget | Fixed-clock node ceiling | Threat spare scale | Learned residual |
| ---------- | ----------------: | -----------------------: | -----------------: | ---------------- |
| Fast       |             50 ms |                   39,936 |                25% | None             |
| Normal     |            150 ms |                  184,000 |                35% | None             |
| Pro        |            650 ms |                2,000,000 |                25% | Frozen mon PST   |

All stages share one work counter and a cooperative deadline. Runtime, JIT,
cache and garbage-collection timing can change a live selection. If no supported
move is available, allocation fails or the selected move cannot be applied,
`suggestion` returns the first deterministic complete legal move. Suggestions
must leave the source game byte-for-byte unchanged.

### Tactical search

Iterative deepening provides a legal move while the search looks for a win.
On interruption it keeps the last completed iteration. Pro can also adopt a
strictly better root challenger if a completed full-window re-search displaced
the prior incumbent.

Tactical search stops when an applied move wins for the original player
and every position on the path has the same active player. The search keeps
the first move of that path and reports its length. Pruning other branches
does not affect a win already reached on the board. A search across turns
can omit a legal early mana defense. Such a score cannot bypass planning
and is capped below the winning band if the search falls back to the tactical
move.

After depth two, every mode can spend up to 512 work units on the first set
of scoring routes. It tries direct routes with increasing numbers
of mon steps, then considers setup moves such as spending a potion for
another push or clearing a pool. Each shorter pass gets 16 units, the
full-movement pass gets 128, and the rest are reserved for setups. Fixed
allowances keep earlier passes from consuming the work needed to find the
same continuation on the next call.

Next, each pool gets a separate pass of up to 768 units. Each pass estimates
the points in reach across all pools and counts each mana once. A Drainer
delivery at one pool can combine with a Spirit assist at another. The search
allows for the return trip from a pool when multiple deliveries are needed.
It ranks Drainer routes by steps per point needed. Ties favor more points,
then usually a pickup near the midpoint between the Drainer and pool,
then a shorter walk to the pickup. When three or more points are needed,
it reserves friendly mana that can score with a single regular step.

A Drainer beside a pool can exchange friendly mana, deliver the replacement,
then score the dropped mana with a regular move. To set up this exchange
with two pickups, it favors collecting the mana farther from the midpoint
first. The Spirit can boost the carrier or bring the replacement closer.
Trading one two-point mana for another on the chosen route keeps its
priority. After scoring, the search usually considers all pools together.
It keeps looking at the same pool if the opposing Drainer beside it still
holds friendly mana that an attack or Spirit exchange could release, or
if the Drainer scores there and the Spirit can still push twice toward
the same pool.
When a second friendly mana is two squares away, walking the first point
home can save both actions for that second delivery.

The search checks for a clear shortest path when ranking carrier steps
toward a pool or a replacement pickup. It can move an ally out of the
way or use a spare step to line up an attack on a blocker. When the
Drainer already carries enough points to win, the search looks for a
blocker on its route before targeting another carrier. A Spirit can push
a guarded occupant directly. Pushing the guard only gets the same priority
when the Spirit has a second push available. If an ally cannot leave the
pool, the search can make room by moving another ally or pushing an enemy
away before the final mana step.

Among equally valuable Spirit targets the search favors one already in
range, but a blocked pool or a nearby opposing carrier can make a shorter
push preferable. The Drainer and Spirit share a movement budget.
If walking to the pickup and pool would leave too few steps for
the Spirit to reach a separate push, the search can try the Spirit first.
A carrier can walk to save a Spirit action when that leaves enough
movement for the next assist. If the carrier already holds enough points
to win and needs a boost, the search saves it before considering a push
on loose friendly mana. When the Spirit needs all remaining steps
to reach a blocked pool, a spare push can clear the pool or move mana
sideways around a blocker. If every push is needed to advance the mana,
the search prefers to move the ally off the pool and away from the
Spirit's approach. It checks for another mana that could win with fewer
pushes before spending that step. Potion detours must leave enough movement
to get into range for both the first and last pushes. A Spirit that spent
its action can prioritize an immediate potion pickup over a bomb. Only
playing the pickup grants the extra action. The search charges every
simulated move to the shared budget, stops at a turn change and requires
a win by the original player.

### Planning complete turns

All public profiles allow at least 21 plies and 32,768 work units. At these
limits the search checks the individual pools and can plan three ordinary
turns. After the scoring passes, iterative deepening runs up to one eighth
of the original work limit, including work already spent. If it reaches that
limit without finding a win, beam search takes over. A timeout or
unsupported state stops both stages. Shallower or smaller internal searches
use the tactical search alone.

The beam keeps several promising positions after each move. Turns can differ
in length, so the search collects finished turns separately and retains the
first move of each line. The table shows the beam widths and how many plans
and replies the search normally compares.

| Mode   | Own beam | Initial plans | Reply beam | Replies per turn | Follow-up beam |
| ------ | -------: | ------------: | ---------: | ---------------: | -------------: |
| Fast   |       26 |            20 |          6 |                2 |              4 |
| Normal |       68 |            44 |         14 |                2 |              7 |
| Pro    |      188 |            92 |         52 |                3 |             22 |

The planner values a centrally placed, awake Angel that can protect a
Drainer on either flank. The bonus per square toward the center falls from
1,900 at 0–0 to 300 when either player reaches four points. To try different
plans, the search groups multi-move turn endings by evaluation, keeping the
best in each band of 160 units in Fast and Normal or 52 in Pro.

The planner keeps extra completed turns up to the width of its own beam.
When only one move remains, it keeps every generated choice. A second
list saves alternatives that lost a score comparison within a band but
started with a different move. It keeps at most one per first move and
band, with the same size limit as the main list. The planner checks the
main list first. If every initial plan loses, it keeps checking until a
plan survives, both lists run out or the search hits its budget.

Before searching a reply or follow-up, the planner checks for a win in that
turn with up to 96 units each for direct routes and setups. Each pool gets
up to 768 units for the opponent's reply, regardless of the length of the
original plan, and 96 for the follow-up. When a pool check finds a winning
reply, subsequent replies try that pool first. The search resets this
ordering for each suggestion. A winning reply rules out the plan. For
each remaining plan the search takes the worst sampled reply. It weights
the positions after the original turn, the reply and the best follow-up
at 18%, 42% and 40%, respectively, from the original player's perspective.
A later win depends on which replies were sampled, so its contribution
is capped below the terminal band.

If every retained plan loses, the planner tries to interrupt the scoring
route. With one to three mon steps left and the regular action spent, it
first tries walking and then moving mana. It considers each first step,
favoring pickups and squares beside loose mana. Swapping identical mana
earns a pickup bonus only if the swap leaves the loose mana farther from
a pool. The planner checks moves of the mana nearest a pool first,
preserving generation order at equal distances. With multiple steps it
also favors blocking a pool, its entrance or an opposing Drainer or
Spirit. If the opposing Drainer is on a pool, the search looks for a
block on the square where a push could bring mana within two steps.
It keeps up to the mode's own beam width of positions after each
subsequent step.

If that pass finds no defense or does not apply, a beam of four positions
looks for attacks on the opposing Spirit and Drainer, including attacks
paid for with a potion. It checks for an open attack square before
committing to an approach. When an awake Drainer away from a pool
can walk to a pickup and score, the planner favors removing the opposing
Spirit over moving the mana or attacking the empty Drainer. The approach
to an empty Drainer gets lower priority when even one Spirit push would
leave it too far from a delivery.

The planner also tries to block a pool or push a carrier away from
the open pools. If the opposing Drainer carries the winning
points, the planner can bring the Angel alongside an ally already
blocking a shortest route. When the opposing Drainer wakes next turn, the
planner considers taking loose mana near a pool or within reach of a
walk and Spirit pushes. When the opponent can collect and deliver mana
by walking, the Spirit can move the mana away. The planner ranks an
approach for this push below a direct attack and favors pushes that
lengthen the opponent's shortest remaining delivery.

The planner checks the opponent's scoring routes and replies before it
accepts a defense. If planning yields no move and work remains, tactical
search resumes at the interrupted depth with its existing tables. All
passes share the original work limit and deadline.

The planner retains the best completed comparison on interruption. If none
finished, it normally keeps the tactical move. When that move ends the turn
and allows a known winning reply, the planner can instead keep another
one-move handoff whose reply search finished without finding a win. It uses
the handoff's score if the follow-up is interrupted.

Each simulated move costs one unit and each evaluation costs another.
Each searcher has a 192 KiB table for positions
already visited in one pass. Both key words and the pass number must match.
Position buffers grow on demand and are reused by the next search.

### Evaluation and caching

The shipped search keeps aspiration windows for Fast and Normal, bounded
transposition data for selective nodes, deterministic ordering for commuting
mon sub-moves, stable preselection of the two highest-priority moves, cached
evaluation and attack tables, and a winning regular-mana step at any point in a
turn. Quiet spirit pushes use ordinary quiet-move ordering while tactical
pushes retain reduction and pruning exemptions. Evaluation models score shape,
mana delivery, one- and two-point drainer trips, attack exposure, and relative
scoring tempo. Selective subtree transpositions carry move ordering only when
their score-bound direction is not known. Pro adds a frozen two-endpoint mon
piece-square residual behind its own weight identity; Fast, Normal, and
equal-valued custom weights never allocate or run it. Transposition scores use
doubled fixed-point Int32 units so the residual's half-point values retain exact
bounds.

The evaluator estimates two Spirit scoring opportunities. A Spirit can push
opposing regular mana directly into a pool for two points. It can also push
its own mana from two squares out and leave the last step for the regular mana
move. Move ordering favors steps toward the two-square push range, ranking
targets by points and then by estimated walking distance. These steps remain
quiet moves. The evaluator checks on-board push origins and walks through empty
squares. A sequence shares one movement budget and spends an action or
potion per push. It can include at most one assist. The evaluator accounts
for vacated squares, the assisted mana's landing square, and whether the
final mon step would end the turn before the push. This estimate excludes
detours to collect items and actions by other mons.

A Drainer carrying two points keeps the two-point trip value while its side
is active or an awake Angel guards it. An unguarded carrier facing the
opponent's turn gets the ordinary trip value. In Fast mode, the estimate of
the opponent's next score combines one delivery with a separate mana step.
The evaluator skips this check when even three points would fall short.

Each searcher caches 256 summaries of loose mana, including Drainer distances,
pickup routes, pool distances and the targets of possible Spirit pushes.
Copies of a position share a counter that assigns a distinct revision to
each change in loose mana. A cache hit requires the same revision and the
same locations of awake Drainers. Loading a new root or changing weight
tables invalidates the summaries. The evaluator still checks pool access,
Spirit routes, score and remaining moves against the current position.

Static evaluation and raw move lists share the same position key. The move
cache stores up to 48 moves and their initial ordering scores per entry in
4,096 slots. Longer lists bypass the cache. Each hit copies the list into
the current ply's workspace before commuting moves are filtered and the
search applies its current ordering preferences. Entries expire at the next
search.

Transposition keys include the prior commuting mon move because it changes
the moves searched. All modes use the same 1,048,576 slots and replacement
rules. A new searcher allocates 2.61 MiB for Fast, 6.81 MiB for Normal or
16 MiB for Pro when it reaches depth two. A reused searcher keeps its
largest table until it is collected, so switching to a smaller budget
requires no new table allocation.

The Fast and Normal layouts use 16-bit and 32-bit indices respectively
into a buffer of 16-byte records. Each negamax call spends a work unit and
stores at most one record, so the node ceiling bounds the buffer. Each search
resets the record count. Lookups check that the record belongs to the current
range and that both key words match, allowing the index to be reused without
clearing it.

The Pro layout uses a dense table. The slot and high key word determine the
bottom 20 bits of the low key word, so the entry can store the generation
in their place. Both layouts store the move and the signed doubled score
with depth, bound type and futility tag.

Bit 26 of the stored move records whether every alternative will remain
quiet even with the maximum history bonus. The first two ordering keys
establish this condition before the remaining moves are ranked. At depth
one or two the search checks for newly eligible killer moves and recomputes
the futility test against the current window. If all alternatives would be
pruned, it searches the stored move without generating the list. A beta
cutoff still takes precedence over pruning. The flag carries no score and
does not change which transposition bounds can be reused.

Each evaluation-cache entry packs both key words, its epoch, and a doubled
score into 16 bytes. Symmetric nonterminal clamping before storage preserves
custom-weight saturation and Pro's half-point scores while reducing cache
storage by 20%.

Drainer exposure carries a larger penalty for immediate attacks and for
attacks that require walking. The active attacker must have enough mon steps
left. If an attack requires the final mon step, the estimate checks whether
regular mana can still move after the attacker leaves its starting square
and occupies the attack square. The same check applies to Spirit approaches.
An attacker moving next turn gets the full movement allowance. Mystic
and Demon threats require an action or potion. Bombs remain independent of
the action count.

Normal also stores a tagged heuristic upper estimate after its own futility
pruning omits a quiet tail. Reuse requires the same depth and an alpha at least
as high as that estimate. The tag separates these entries from verified bounds
and preserves selectivity on every hit.

The active deterministic contract is
[automove decisions v22](../test-data/automove-decisions/v22/README.md). It covers
18 states across all three preferences, or 54 decisions, with
`performance.now()` fixed at zero. The tests also replay all 36 Fast and
Normal decisions with fresh searchers so each uses its compact table.
The READMEs and manifests beside every
protected automove corpus contain the historical provenance; do not duplicate
or rewrite that history here.

See the [paired comparison](automove-strength.md) for v22 results and instructions
for running the same matches against an earlier build.

Historical promotion results and provenance corrections are in the
[automove promotion archive](archive/automove-promotions.md). The
[September 2026 closeout](archive/automove-experiments.md) retains subsequent
experiment findings and supporting evidence.

## Validation, release, and data

`npm run check` is the canonical repository gate. It formats, lints,
type-checks, runs unit and corpus tests, replays complete games, verifies
protected data, builds the package, and validates its Node, browser, worker,
runtime, declaration, and tarball surfaces. The compressed rules regression
corpus is run through `./scripts/run-rules-tests.sh`; an integrity-only
complete-games check is available as
`node ./scripts/run-complete-games.mjs --check-only`.

Release preparation uses `npm run bump`, followed by
`npm run publish -- --check-only`; `npm run publish` performs the validated
publish from a clean worktree.

All existing payloads under `test-data/complete-games/v1/`,
`test-data/automove-decisions/`, and `test-data/compatibility-edge-cases/v1/`,
plus `test-data/rules-regressions.jsonl.gz`, are immutable. Never normalize,
deduplicate, reorder, regenerate, or replace them. Put a changed source corpus
in a new version directory and put derived reports under `target/` or the OS
temporary directory.
