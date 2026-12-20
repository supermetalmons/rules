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
| `selector`                                            | Public preference profiles, deadlines, and optional searcher reuse               |
| `suggestion`                                          | Source-pure application checks and deterministic legal fallback                  |

The public profiles are fixed:

| Preference | Wall-clock budget | Fixed-clock node ceiling | Threat spare scale | Learned residual |
| ---------- | ----------------: | -----------------------: | -----------------: | ---------------- |
| Fast       |             50 ms |                   39,936 |                25% | None             |
| Normal     |            150 ms |                  184,000 |                35% | None             |
| Pro        |            650 ms |                2,000,000 |                25% | Frozen mon PST   |

Search is cooperative, so runtime, JIT, cache, and garbage-collection timing
can change a live selection. Reaching the deadline normally retains the
supported nonzero move from the last completed iteration. Pro may instead adopt
a strictly better root challenger from the interrupted iteration, but only
after that challenger displaced the prior incumbent in a completed full-window
re-search. Fast and Normal do not use this rule. If no supported move is
available, the packed state is unsupported, allocation fails, or a selected
move cannot be applied, `suggestion` returns the first deterministic complete
legal move. Suggestions must remain legal and leave the source game
byte-for-byte unchanged.

A completed winning scout with no turn handoff or selective pruning ends
search immediately in every mode. It skips the full-window re-search and
aspiration widening that would only refine the winning score. Static
evaluations and stored nonterminal bounds cannot reach the terminal score
band. The handoff guard excludes cross-turn claims whose suggestion tree
may omit a legal early mana defense.

After depth two, every mode can spend up to 512 of its remaining work units
looking for a win this turn. It tries direct routes with increasing numbers
of mon steps, then considers setup moves such as spending a potion for
another push or clearing a pool. Each shorter pass gets 16 units, the
full-movement pass gets 128, and the rest are reserved for setups. Fixed
allowances keep earlier passes from consuming the work needed to find the
same continuation on the next call.

The search counts each available mana once when estimating how many points
are in reach. It verifies candidates by playing the moves, charges each move
to the normal budget and stops a line at a turn change. A win requires a
terminal position for the original player. Otherwise ordinary search continues
with the remaining budget.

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
[automove decisions v21](../test-data/automove-decisions/v21/README.md). It covers
13 states across all three preferences, or 39 decisions, with
`performance.now()` fixed at zero. The tests also replay all 26 Fast and
Normal decisions with fresh searchers so each uses its compact table.
The READMEs and manifests beside every
protected automove corpus contain the historical provenance; do not duplicate
or rewrite that history here.

See the [paired comparison](automove-strength.md) for v21 results and instructions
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
