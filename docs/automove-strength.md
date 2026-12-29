# Automove strength

## v24 final scoring and defense checks

Fast, Normal and Pro each won a majority of live games with both colors against 0.4.13
and v23. The final build won **293 of 384 games (76.3%)** against
0.4.13 and **274 of 384 (71.4%)** against v23. Both engines used
the same mode. Results are wins and losses for the final build.

| Mode   | Against 0.4.13 | Win rate | Paired p | Against v23 | Win rate | Paired p |
| ------ | -------------: | -------: | -------: | ----------: | -------: | -------: |
| Fast   |          97–31 |   75.78% |  < 0.001 |       89–39 |   69.53% |  < 0.001 |
| Normal |         100–28 |   78.13% |  < 0.001 |       94–34 |   73.44% |  < 0.001 |
| Pro    |          96–32 |   75.00% |  < 0.001 |       91–37 |   71.09% |  < 0.001 |

Each comparison used the same 64 recorded starts at offset 1280,
including 62 Classic starts. We played both colors at every start
and checked all 76,441 moves by replaying them on both engines. The
two-sided sign test compares the number of pairs won with both colors
by each engine. The p-values are per comparison. Live results depend
on hardware and load.

### Final exchange and regression checks

The [first comparison after the five fixes](#v24-scoring-and-timing-review-before-the-exchange-change)
produced 3,529 additional positions with a same-turn win. At start 662,
after 55 moves, Fast and Pro missed an exchange that Normal found.
The published Pro engine also found it. The Spirit can push the
opposing Drainer onto loose mana, then push the dropped supermana
into reach of the friendly Drainer. Trading the current one-point load for
supermana allows a two-point delivery, and the free mana step adds
the third point.

The final search gives that exchange priority when two pushes are
available and the carrier has a step to spare. On the 3,529 positions
all three modes now win every turn under a fixed clock. The 595
new review positions and 105 previous positions also pass in all three
modes under both clocks. On the other 635,682 earlier positions, the
final build kept every win the preceding relay build had found.

The final matches produced 2,639 further positions from winning
turns. Fast missed four, Normal two and Pro none with the clock fixed.
These were exactly the same misses as the earlier relay build.
Release 0.4.13 missed 15, 13 and nine respectively. One of the Fast
misses, at start 1319 after 100 moves, was a win for 0.4.13. The
samples contain related positions from the same turn.

All modes still won all 7,201 recorded finishes and avoided the
tested replies in all 90 standard defenses under fixed and live
clocks. The older and recent defensive samples gave the same gains
as the [build before the exchange change](#defense-and-timing).
The deeper reply at start 906 still works against all builds.

The release checks cover the five reported problems, the exchange at
662 and additional controls for both sides. All 759 tests passed on Node.js
22.13.0 and 26.14.0, including 44 added during this review.
The final search matched the saved decisions and the two review samples
on Node.js 22.13.0, 24.0.0 and 26.14.0. JavaScriptCore reproduced the
saved decisions and found all 7,901 wins from the complete games and
review positions per mode.

### Reproducing the final checks

The final bundle has SHA-256
`9914a1056614ea5eedea464a956c61d21e8b816ea571fe6ddfde154cf7a94be4`
after embedding the shared rules module. Run the first block under
[Reproducing v24](#reproducing-v24), then the following commands from
the repository root in the same Bash session with Node.js 26.14.0.

```sh
npm run build
for policy in fixed live; do
  flags=()
  if [ "$policy" = live ]; then flags=(--live); fi
  node scripts/check-automove-finishes.mjs "${flags[@]}"
  node scripts/check-automove-defenses.mjs --baseline "$relay/mons-rules.js" "${flags[@]}"
done
for baseline in "$ref/0.4.13" "$ref/v23"; do
  for pair in fast/5 normal/7 pro/10; do
    mode=${pair%/*}
    node scripts/compare-automove.mjs --baseline "$baseline/mons-rules.js" \
      --mode "$mode" --offset 1280 --pairs 64 --workers "${pair#*/}" \
      > "$baseline/final-$mode.jsonl"
  done
done
```

The separate replay archive includes the starting positions, recorded
moves, control lines and builds used in both sets of comparisons.

## v24 scoring and timing review before the exchange change

Before the final exchange change, the search won **293 of 384 games (76.3%)** against 0.4.13.
On the same 64 recorded starts per mode, it won **286 of 384 games (74.5%)**
against v23. Each side used the same mode under live deadlines.
We swapped colors at every start. The table gives wins and losses
from the updated engine's perspective.

| Mode   | Against 0.4.13 | Win rate | Paired p | Against v23 | Win rate | Paired p |
| ------ | -------------: | -------: | -------: | ----------: | -------: | -------: |
| Fast   |         104–24 |   81.25% |  < 0.001 |       89–39 |    69.5% |  < 0.001 |
| Normal |         100–28 |    78.1% |  < 0.001 |       99–29 |    77.3% |  < 0.001 |
| Pro    |          89–39 |    69.5% |  < 0.001 |       98–30 |    76.6% |  < 0.001 |

The first v23 sample used 32 different starts at offset 1040. Fast and
Normal each went 45–19. Pro went 30–34, with five pairs won, 20 split
and seven lost. That close result prompted the larger comparison
above at offset 640. The larger sample included 63 Classic starts.
The two-sided sign test counts pairs where one engine won both games.
The p-values apply to each comparison separately. Live results depend
on hardware and load.

Across both v23 samples the combined records were
134–58 in Fast, 144–48 in Normal and 128–64 in Pro.

Against the [preceding relay build](#v24-relay-fixes), Fast and Normal
each went 33–31 and Pro went 32–32. Each mode played 32 pairs under a
fixed clock. Only four of the 96 pairs had the same engine win both
games. These results do not establish a higher general win rate against
that build. We verified 120,417 moves across the 1,152 general games by
replaying them through both participating engines.

### What changed

- **Search time for a finish.** When the Drainer holds friendly mana
  and two points are needed, an urgent Spirit step can use half of
  the remaining pool search. That leaves room to try a Drainer step
  into boost range. After scoring at one pool, the search can still
  pursue an opposing carrier toward a different pool with the remaining
  Spirit pushes.
- **Pickups and passes.** The search gives an in-range boost a chance
  before a long walk to a pickup. A pass that brings a two-point pickup
  within walking distance keeps its priority. For an exchange, the search
  checks that enough steps and pushes remain to reach the pool.
- **Immediate threats.** When both players are within two points of
  winning, the planner checks whether the opposing Drainer is close
  to a pool. It switches to tactical play if its own Drainer is recovering
  or if it has a potion and the opposing Drainer carries mana. In the
  latter case, this keeps a Spirit-assisted Mystic attack available.
- **Fast defense.** With four steps and the regular action left, Fast can
  limit the number of walks it explores so it has time to consider an
  interception. It keeps the wider search when its own Drainer can
  contest the delivery with a step to spare, unless an immediate Spirit
  push warrants the narrower pass.
- **Early deadlines.** After the last mon step and regular action, Fast
  limits extra work on replies involving potions. Each potion allows
  128 units up to the ordinary 768-unit retry limit. A pool can still
  use its remaining work. Normal and Pro keep the full retry. The
  three modes have the same total work limits and time targets as before.

### Review positions and scoring coverage

We selected 595 distinct legal variations where a scoring probe favored
0.4.13. Each of the 434 source positions has a known win. The sample
contains related lines and rotations, including 524 reduced boards.
The public API check first verifies a winning route. It then calls
`suggestMove` one move at a time and accepts any win on the original
turn. The table counts positions won under a fixed clock.

| Mode   | 0.4.13 | Before these fixes | After |
| ------ | -----: | -----------------: | ----: |
| Fast   |    595 |                361 |   595 |
| Normal |    595 |                563 |   595 |
| Pro    |    595 |                577 |   595 |

The fixes recovered 242 distinct positions missed in at least one
mode. Ten had been missed in all three modes. Of the 71 positions
with all ten mons, 40 had been missed in at least one mode. All 105
positions from the preceding review and the 36 earlier checks still
passed. These targeted samples measure tactical coverage.

Node.js 22.13.0, 24.0.0 and 26.14.0 agreed on the moves from both
review sets and matched the 54 saved v24 decisions. JavaScriptCore
also matched those decisions and won all 7,901 recorded and review
positions per mode with a fixed clock.

On the other 635,682 previously tested winning positions, no mode lost
a win that the preceding build found. Both builds had the following
misses.

| Sample                | Positions | Fast | Normal | Pro |
| --------------------- | --------: | ---: | -----: | --: |
| Known wins            |   584,265 |   14 |      6 |   3 |
| Additional variations |    49,625 |    0 |      0 |   0 |
| Earlier matches       |       397 |    1 |      0 |   0 |
| Relay matches         |     1,395 |    1 |      1 |   0 |

### Defense and timing

In 4,681 positions from the losing player's last turn in earlier
matches, Fast stopped ten more immediate replies than the preceding
build, including all eight reported Fast cases. Normal also stopped the
reported attack at start 410. We tested the recorded line and asked
Fast to find a fresh reply. A deeper search of the changed handoffs
found a different winning reply at start 906 after 83 inputs. The same
nine-move sequence won against 0.4.13, the preceding build and the
new build. Counting that position as a loss for both builds leaves
**nine additional defenses** and no new losses on this screen.

We also checked an older sample of 46,935 positions in Fast, 1,761
in Normal and 561 in Pro. The deeper check found seven additional
defenses in Fast and no new losses in the three modes. The two
defensive samples overlap. These checks only establish whether the
tested replies could win on the next turn.

In the 90 standard defense cases we also simulated an early deadline
on a warmed Fast search. At check five, after 10,240 work units,
the recorded winning reply succeeded nine times, down from 14. Games
95, 175, 762, 952 and 1278 all recovered. At check three both builds
missed 27 cases. At checks seven and nine neither missed a case.

All three modes won every review position and all 7,201 recorded
finishes under both clock settings. They also avoided the tested replies
in all 90 standard defenses with the full search budget and under
live deadlines.

On 32 recorded starts at offset 532, after 12 warmups per mode, median
suggestion times in milliseconds changed from 20.22 to 20.10 in Fast,
82.57 to 77.31 in Normal and 650.68 to 650.67 in Pro. We alternated
the order of the two builds. The Pro measurements include time spent
returning the move after the 650 ms target.

### Reproducing the five fixes

The tested public bundle has SHA-256
`62986396dfb5ae447d4a965360055393d97d323b2ec6f2d7f1b73ae4413cb486`
after embedding the shared rules module. In a Bash session with
Node.js 26.14.0, run the first block under
[Reproducing v24](#reproducing-v24) to reconstruct the references.
Continue in the same session from the repository root.

```sh
mkdir -p "$five/scripts" "$five/dist"
cp scripts/check-automove-{defenses,finishes}.mjs "$five/scripts/"
cp "$five/"*.js "$five/dist/"
ln -s "$PWD/test-data" "$five/test-data"
for policy in fixed live; do
  flags=()
  if [ "$policy" = live ]; then flags=(--live); fi
  node "$five/scripts/check-automove-finishes.mjs" "${flags[@]}"
  node "$five/scripts/check-automove-defenses.mjs" --baseline "$relay/mons-rules.js" "${flags[@]}"
done
compare_five_fixes() {
  local baseline=$1 offset=$2 count=$3 fast=$4 normal=$5 pro=$6 mode
  shift 6
  for mode in fast normal pro; do
    node scripts/compare-automove.mjs --baseline "$baseline/mons-rules.js" \
      --candidate "$five/mons-rules.js" \
      --offset "$offset" --pairs "$count" --mode "$mode" --workers "${!mode}" \
      "$@" > "$baseline/five-fixes-$mode-$offset.jsonl"
  done
}
compare_five_fixes "$relay" 960 32 4 5 10 --fixed
compare_five_fixes "$ref/0.4.13" 640 64 5 7 10
compare_five_fixes "$ref/v23" 1040 32 5 7 10
compare_five_fixes "$ref/v23" 640 64 5 7 10
```

The verification archive also includes the review positions, game
histories, changed defensive turns, early-deadline checks, JavaScript
builds and standalone replay scripts.

## v24 relay fixes

Fast, Normal and Pro each beat the published 0.4.13 engine under live
deadlines, winning **286 of 384 games (74.5%)** in total. Each also
beat v23. Against the [immediately preceding build](#v24-scoring-and-defense-fixes)
the three fixes recovered **220 missed finishes** across the modes.
The general matches against that build were even.

| Mode   | Against 0.4.13 | Win rate | Against v23 | Win rate |
| ------ | -------------: | -------: | ----------: | -------: |
| Fast   |          98–30 |    76.6% |       42–22 |    65.6% |
| Normal |          94–34 |    73.4% |       45–19 |    70.3% |
| Pro    |          94–34 |    73.4% |       48–16 |    75.0% |

Each side used the same mode. We swapped colors at 64 recorded starts
per mode against 0.4.13 (offset 400) and 32 against v23 (offset 600).
The samples included 61 and 31 Classic starts respectively. Every mode
won a majority with each color in both comparisons. Live results depend
on hardware and load.

| Mode   | Won both / split / lost both vs 0.4.13 | Paired p | Won both / split / lost both vs v23 | Paired p |
| ------ | -------------------------------------: | -------: | ----------------------------------: | -------: |
| Fast   |                            36 / 26 / 2 |  < 0.001 |                         13 / 16 / 3 |    0.021 |
| Normal |                            36 / 22 / 6 |  < 0.001 |                         13 / 19 / 0 |  < 0.001 |
| Pro    |                            32 / 30 / 2 |  < 0.001 |                         18 / 12 / 2 |  < 0.001 |

The two-sided sign test counts pairs where one engine won both games.
The p-values are per comparison. Both engines agreed on the results
of all 55,325 moves in these live matches.

### Comparison with the build before the three fixes

In the 105 review positions the player to move always has a win.
We played each position to the end twice with a fixed clock, swapping
colors. When the earlier build missed the immediate win it could still
win later. The revised engine never lost both games of a pair.

| Mode   | Games won–lost | Won both | Split | Lost both |
| ------ | -------------: | -------: | ----: | --------: |
| Fast   |        106–104 |        1 |   104 |         0 |
| Normal |        110–100 |        5 |   100 |         0 |
| Pro    |         114–96 |        9 |    96 |         0 |

In a separate fixed-clock comparison on 32 recorded starts at offset
900, each mode finished 32–32 against the preceding build. Both colors
produced identical move sequences in 95 of the 96 pairs. The exception
was Pro at start 931, where the moves diverged after 147 inputs and
Black still won both games. This sample shows no general win-rate
advantage over the preceding build.

### What the three fixes cover

1. Once a mon has moved, a potion can keep a multi-action finish alive.
   The leading two-point carrier move or urgent Spirit step can now use
   three quarters of the remaining pool search. The search also considers
   approaching a winning pickup before spending pushes and walking a load
   home to save pushes for a four-point finish.
2. If the Spirit and a regular mana step can score both points, the
   search keeps that line ahead of moving a two-point Drainer into boost
   range. A one-point load still gets the boost bonus.
3. A Drainer holding two points keeps its delivery route when it can win
   directly or with a regular mana step. That lets the search move an ally
   out of the way before chasing a pickup from the opposing Drainer.

The per-mode work limits and deadlines are unchanged. The
[scoring tests](../tests/automove/scoring-routes.test.ts) replay a legal
winning line, then let each mode choose its own moves. The 20 review
groups cover all 83 positions that failed in at least one mode. A
further test covers a separate Spirit relay. All 21 failed on the
preceding build.
The [move ordering tests](../tests/automove/moves.test.ts) cover both
one-point and two-point loads, with and without a separate mana step.
Two ordering cases also failed before the fixes. All 27 targeted
tests passed after the changes.

### Tactical checks

The review selected 105 positions from 20 sources where a scoring probe
favored 0.4.13. Many share a winning continuation. The table counts
same-turn wins with a fixed clock. Each engine played one suggestion at
a time from the same public game state.

| Mode   | 0.4.13 | Before the three fixes | After |
| ------ | -----: | ---------------------: | ----: |
| Fast   |    105 |                     22 |   105 |
| Normal |    105 |                     35 |   105 |
| Pro    |    105 |                     38 |   105 |

The fixed-clock move sequences matched on Node.js 22.13.0, 24.0.0 and
26.14.0. JavaScriptCore found every review win and matched the 54 saved
v24 decisions. All 36 checks from the [previous review](#review-cases)
still passed.

We also replayed [584,265 known wins](#winning-turns), the 397 extra
positions from the preceding matches and 49,625 legal variations from
16,680 other sources. The variations exclude the 20 review sources and
have separate winning lines verified through the public API. One of
those variations supplied the extra Spirit relay test. These are
development checks with related positions.

| Mode   | Misses on 584,265 in 0.4.13 | Before | After | Misses on 397 | Misses on 49,625 before → after |
| ------ | --------------------------: | -----: | ----: | ------------: | ------------------------------: |
| Fast   |                         628 |     16 |    14 |             1 |                           2 → 0 |
| Normal |                         461 |      6 |     6 |             0 |                           2 → 0 |
| Pro    |                         296 |      3 |     3 |             0 |                           0 → 0 |

No mode lost a previously found win on these samples. The one Fast
miss on the 397 positions was unchanged. On the 49,625 variations,
0.4.13 missed 48 in Fast, 33 in Normal and 10 in Pro.

For defense, Fast replayed all 46,935 losing-side positions from the
[previous comparison](#defensive-turns). Normal and Pro replayed all
261 positions with a changed handoff in that comparison and a further
1,500 and 300 positions respectively, ordered by the SHA-256 of the FEN.
Seven Fast positions led to a different board at the end of the turn.
Six still allowed an immediate winning reply. At start 470, ply 77,
the earlier reply failed and a search of 372,469 states found no other
same-turn win. No tested Normal or Pro position changed hands on a
different board.

The 768 general match games supplied 3,065 distinct positions from
winning turns. After excluding the samples above, 1,395 remained.
With a fixed clock, Fast and Normal each missed one win, at start 434
after 78 inputs, and Pro found every win. The preceding build had the
same results. The 0.4.13 build missed four, three and one respectively.

All three modes found all 105 review wins and all 7,201 recorded
finishes with both fixed and live clocks. Each mode also avoided the
recorded and Fast winning replies on all 90 standard defense checks
under both clock settings.

### Suggestion time after the relay fixes

We timed single suggestions from 32 recorded starts at offset 532
after 12 warmups per mode, alternating the order of the two builds.
Times are in milliseconds. Pro used the full 650 ms target in both
builds. The clock check and return to the caller can take slightly
longer than the target.

| Mode   | Previous upper median | New upper median | Previous 95th percentile | New 95th percentile |
| ------ | --------------------: | ---------------: | -----------------------: | ------------------: |
| Fast   |                 17.49 |            16.29 |                    21.72 |               22.23 |
| Normal |                 58.55 |            60.32 |                    79.82 |               78.31 |
| Pro    |                650.57 |           650.55 |                   650.91 |              651.15 |

### Reproducing the relay checks

The tested bundle has SHA-256
`0a93528aec275c96fcfad629f0c19987e6e71c6c90d075f4506969e9b4200f1a`
after embedding the shared module. Run the first block under
[Reproducing v24](#reproducing-v24), then run the following in the
same Bash session with Node.js 26.14.0.

```sh
mkdir -p "$relay/scripts" "$relay/dist"
cp scripts/check-automove-{defenses,finishes}.mjs "$relay/scripts/"
cp "$relay/"*.js "$relay/dist/"
ln -s "$PWD/test-data" "$relay/test-data"
for policy in fixed live; do
  flags=()
  if [ "$policy" = live ]; then flags=(--live); fi
  node "$relay/scripts/check-automove-finishes.mjs" "${flags[@]}"
  node "$relay/scripts/check-automove-defenses.mjs" --baseline "$preRelay/mons-rules.js" "${flags[@]}"
done
relay_matches() {
  local baseline=$1 offset=$2 count=$3 fast=$4 normal=$5 pro=$6 mode
  shift 6
  for mode in fast normal pro; do
    node scripts/compare-automove.mjs --baseline "$baseline/mons-rules.js" \
      --candidate "$relay/mons-rules.js" \
      --offset "$offset" --pairs "$count" --mode "$mode" --workers "${!mode}" \
      "$@" > "$baseline/relays-$mode.jsonl"
  done
}
relay_matches "$ref/0.4.13" 400 64 5 7 10
relay_matches "$ref/v23" 600 32 5 7 10
relay_matches "$preRelay" 900 32 4 5 7 --fixed
```

The separate verification archive contains the starting FENs, move
histories, fixed-clock inputs, before and after builds, and a replay
script. Its `review/replay.mjs` checks the review positions and
`focused.mjs` plays those positions to the end of the game.

## v24 scoring and defense fixes

Fast, Normal and Pro each won a majority as White and as Black against
0.4.13 and v23 under live deadlines. The new search won **753 of 960 games
(78.4%)** against 0.4.13 and **695 of 960 (72.4%)** against v23. Each
comparison used the same mode on both sides. The revised search passed
[all 36 review checks](#review-cases) covering the six regressions.

| Mode   | Against 0.4.13 | Win rate | Against v23 | Win rate |
| ------ | -------------: | -------: | ----------: | -------: |
| Fast   |         257–63 |    80.3% |      231–89 |    72.2% |
| Normal |         250–70 |    78.1% |      244–76 |    76.3% |
| Pro    |         246–74 |    76.9% |     220–100 |    68.8% |

We swapped colors from 160 recorded starts per mode at offset 200 for
0.4.13 and 1200 for v23. Each sample had 155 Classic starts. The exact
two-sided sign test on pairs where one engine won both games gave
p < 0.001 in all six comparisons. The builds agreed on all 193,538
moves during replay. Live results depend on hardware and load.

### Compared with the preceding v24 build

The fixes improved scoring and defense in all three modes. The
head-to-head games with the [preceding v24 build](#v24-tactical-follow-up)
were close to even. The current build won **4,578 of 9,150 games
(50.03%)**. Both builds played both colors at all 1,525 distinct
recorded starts per mode, using a fixed clock and equal work limits.

| Mode   | Wins–losses | Win rate | Swept | Split | Lost both | Identical move sequences | Paired p |
| ------ | ----------: | -------: | ----: | ----: | --------: | -----------------------: | -------: |
| Fast   | 1,530–1,520 |   50.16% |     6 | 1,518 |         1 |                    1,468 |    0.125 |
| Normal | 1,524–1,526 |   49.97% |     2 | 1,520 |         3 |                    1,505 |    1.000 |
| Pro    | 1,524–1,526 |   49.97% |     1 | 1,522 |         2 |                    1,493 |    1.000 |

The builds played identical moves in 4,466 of 4,575 pairs. Only 15
pairs had the same build win both games. The last column gives the
two-sided sign test on those pairs. The sample does not establish
a higher general win rate over the preceding v24 build.

We checked the six pairs the current build lost with both colors.
Fast lost both games at start 1008, Normal at 9, 945 and 1292, and Pro
at 607 and 1480. We replayed both versions of the first turn where
the builds chose different moves. Neither build allowed a win on the
next turn in the replies we tested. When we gave both builds the
loser's last turn in each game, they left the same position.

The Pro run at offset 900 stopped after 114 pairs during an app
update. We replayed the last 90 pairs in that batch. The 24 overlapping
pairs matched move for move and count once in the results.

### Other fixed-clock matches

Each mode played 0.4.13 from 160 recorded starts at offset 720.
The comparison against v23 used all 12 layouts. For each layout we
used the initial position and the positions after every legal first move,
for 18 pairs per layout. Every mode won at least 24 of 36 games
on every layout.

| Mode   | Against 0.4.13 | Win rate | Against v23 across layouts | Win rate |
| ------ | -------------: | -------: | -------------------------: | -------: |
| Fast   |         231–89 |    72.2% |                     371–61 |    85.9% |
| Normal |         252–68 |    78.8% |                     365–67 |    84.5% |
| Pro    |         232–88 |    72.5% |                     355–77 |    82.2% |

With the current build on both sides, Normal beat Fast 190–130 and
Pro beat Normal 193–127. Both comparisons used 160 recorded starts at
offset 500. The longest game lasted 484 moves. At start 530 Normal
won as Black against Pro, with no repeated position even when ignoring
the turn number. The runner allows 1,400 moves in cross-mode games.

All 13,966 games in the general comparisons reached a winner.
Both engines in each match agreed on all 1,543,689 moves in replay.

### Review cases

The six regressions affected 12 positions where 0.4.13 had played better
than the preceding v24 build. Testing each position in all three modes
gave 36 trials. The preceding build passed 10, the release passed 32
and the current build passed **36 of 36** with both live and fixed
clocks. Fast went from 0 to 12 passes, Normal from
5 to 12 and Pro from 5 to 12. The fixes cover all 16 missed wins
and seven lost defenses from the review.

The wider check went back to the start of the turn at 846. Each mode
avoided the winning reply from all six positions through the reviewed
decision. Fast also restored the block at 910 from four positions in
one turn. Normal restored its defenses at 135, 407 and 951. The
additional scoring checks included ten positions from eight starts.
These checks passed under both clocks in Node.js and with the clock
fixed in JavaScriptCore.

We played each review position and its 180-degree rotation with
colors swapped through to the end, once with each build as White. In
these 24 pairs per mode, the current build beat the preceding build
29–19 in Fast, 25–23 in Normal and 26–22 in Pro, for an overall score of
**80–64**. The current build won both games in eight pairs, and 64 pairs
split. All three modes won both
games at start 846. These positions were selected for known mistakes,
and rotations are related to their originals. These games show the
effect of the fixes in those situations. They are separate from the
general match results.

### Scoring and defense

The [scoring tests](../tests/automove/scoring-routes.test.ts) first play a
known winning line. They then let each mode choose its own moves from the
same position. The [defense tests](../tests/automove/defensive-turns.test.ts)
check the handoff against a recorded winning line and a fresh Fast reply.

- At starts 1134 and 1114, a high-priority Spirit approach gets more
  time when a potion can fund a second push. A lower-priority approach
  keeps its usual allowance so Normal can see the winning reply at 951.
  If a single point wins for the opponent, the search leaves time for
  other replies. That lets Fast find the mana block at 910.
- At 846, the shortest path to the last point is blocked. Stepping
  sideways lets the Spirit push the carrier onto a clear route. Finding
  this win early also helps the defender block it. When both Drainers
  are recovering, Fast can also look for a walking defense from the
  start of the turn.
- At 1083 the Spirit can change targets before it runs out of steps.
  At 1151 the search checks for a path to the Mystic's firing square
  before sending an ally out of the way.
- At 165, 972 and 927 the scoring search finds the exchange, assist or
  two-pass delivery before the turn planner can favor a longer setup.
  A subsequent match exposed a similar missed win at 1316. When the
  Drainer and Spirit target the same second point, the Spirit can
  leave its base first to make the assist.
- At opening 18 the Spirit can move an opposing carrier onto loose
  mana and pass the dropped two-point load to its own Drainer.
  Seeing this exchange also lets Normal block the winning reply.
  All three modes found the win in two versions of the position.
  The preceding build and 0.4.13 missed both wins in every mode.
- At 497 a two-point Spirit push and the regular mana step can
  supply three points. At 760 the carrier can walk home without
  waiting for the Spirit. Related tests cover switching push targets,
  clearing a detour, exchanging supermana and passing to a Drainer on
  a pool. A detour must leave time to move the ally blocking it. That
  preserves the defenses at 135 and 407.
- At 385, 393 and 415 Fast can look beyond the last opponent reply
  and check more attacks on a loaded Drainer beside a pool. At 816
  it checks the walking block separately from potion actions.

The [search limits](architecture.md#tactical-search) and public API are
unchanged. Node.js and JavaScriptCore both reproduced the 54 archived
v24 decisions and agreed on the 36 review checks with the clock fixed.
All three modes passed the 7,201 recorded finishes and 90 last-move
defenses in Node.js with both live and fixed clocks.

### Winning turns

The development check includes 584,265 distinct positions with a known
win for the player to move. It combines the previous 367,574 positions,
116 additional positions from review lines and their continuations,
192,891 rotations with colors swapped, 5,207 positions from an initial
trial and its rotated continuations, and 18,477 more from a second round
of games. We checked the first 192,891 rotations by replaying 601,377
moves through the public API.

These trials exposed the scoring cases at starts 1316, 497 and 760. We
added tests for the missed routes and reran all matches after the fixes.
Each mode played every position one suggestion at a time with a fixed
clock.

| Mode   | Misses on 0.4.13 | Misses before these fixes | Misses after | Previously found wins lost |
| ------ | ---------------: | ------------------------: | -----------: | -------------------------: |
| Fast   |              628 |                        41 |           16 |                          0 |
| Normal |              461 |                        25 |            6 |                          0 |
| Pro    |              296 |                        16 |            3 |                          0 |

The last column compares each mode with both earlier builds. These
positions include related moves from the same turn and examples used
during development. The counts measure tactical coverage.

The 13,966 general match games produced 41,304 distinct positions
from winning turns. Of these, 397 were absent from the development
set. Normal and Pro won all 397 with a fixed clock. Fast won 396,
missing the same line as the preceding build at start 199 after
188 moves. On 0.4.13 the corresponding misses were three in Fast,
two in Normal and one in Pro.

### Defensive turns

We used the public API to play 46,935 distinct positions in each mode.
The positions came from the losing side's last turn in earlier games.
We compared the positions left to the opponent.
For changed positions we tried the recorded win, scoring searches and
fresh replies from all three modes. We also searched the packed legal
moves with an optimistic bound on the points in reach. We replayed
each winning line with the public rules. A gain means that only the
preceding build left a winning reply we found. A loss means that
only the current build did.

| Mode   | Changed positions | Gains | Losses | Starts with gains |
| ------ | ----------------: | ----: | -----: | ----------------: |
| Fast   |               232 |    37 |      0 |                16 |
| Normal |                60 |    30 |      0 |                 9 |
| Pro    |                56 |    20 |      0 |                 9 |

Several positions can come from the same turn. We checked the changed
turns again with the internal search. The counts describe the replies
we tried. A defense that passed may still allow a win.

We then played both colors to completion from all 210 positions
where at least one mode left a different position, excluding the
12 review starts and 14 others used during development.
Each mode faced the same positions. The last column keeps only the
earliest change for each of the 100 source starts. Positions were
chosen for differences between builds, so the results describe this
subset of defensive turns.

| Mode   | All continuations | One position per start |
| ------ | ----------------: | ---------------------: |
| Fast   |           209–211 |                 99–101 |
| Normal |           214–206 |                 101–99 |
| Pro    |           210–210 |                100–100 |

One build won both games in just five of the 630 pairs. Normal
swept four pairs from the same turn at recorded start 828. Fast lost
one pair at opening 1. Neither Fast build conceded an immediate win
there in the replies tested. The games ended 38 and 43 moves later.

### Time per suggestion

Mean time per suggestion changed by less than 1 ms in each mode.
We alternated the current and preceding builds on 96 recorded starts
at offset 532 after 12 warm-ups per mode. No matches ran during timing.

| Mode   | Previous mean | Current mean | Current p95 | Current maximum |
| ------ | ------------: | -----------: | ----------: | --------------: |
| Fast   |      13.52 ms |     13.55 ms |    17.79 ms |        19.12 ms |
| Normal |      48.75 ms |     48.79 ms |    55.17 ms |        60.47 ms |
| Pro    |     605.44 ms |    604.50 ms |   650.54 ms |       651.02 ms |

Both builds finished all Fast and Normal calls within their deadlines.
Pro checks the clock between batches. The current build reached or exceeded
650 ms on 25 calls, compared with 26 previously.

### Reproducing the scoring and defense checks

The [match runner](../scripts/compare-automove.mjs) embeds the shared
rules module before hashing. The tested bundle has SHA-256
`66920a8568602c480b47f0eff0f0feeb0735f30043e457c5a7a7eaeefebc36fe`.
We used Node.js 26.14.0. Run the first block under
[Reproducing v24](#reproducing-v24) and then these commands in the
same Bash session. This section uses the build before the relay changes.
The two tactical scripts import a sibling `dist` directory, so the
commands run copies of the scripts alongside that build.

```sh
compare_modes() {
  local opponent=$1 offset=$2 total=$3 mode workers
  local fast=$4 normal=$5 pro=$6
  shift 6
  for mode in fast normal pro; do
    workers=${!mode}
    node scripts/compare-automove.mjs --baseline "$opponent/mons-rules.js" \
      --candidate "$preRelay/mons-rules.js" \
      --offset "$offset" --pairs "$total" --mode "$mode" --workers "$workers" \
      "$@" > "$opponent/defense-$mode-$offset.jsonl"
  done
}
compare_modes "$ref/0.4.13" 200 160 5 7 10
compare_modes "$ref/v23" 1200 160 5 7 10
compare_modes "$preFix" 1080 160 5 6 6 --fixed
for batch in 0/180 180/180 360/180 540/180 720/180 900/180 1240/144 1384/141; do
  compare_modes "$preFix" "${batch%/*}" "${batch#*/}" 6 6 15 --fixed
done
compare_modes "$ref/0.4.13" 720 160 5 6 10 --fixed
compare_modes "$ref/v23" 0 216 6 6 12 --fixed --openings
node scripts/compare-automove.mjs --baseline "$preRelay/mons-rules.js" \
  --candidate "$preRelay/mons-rules.js" --baseline-mode fast \
  --mode normal --offset 500 --pairs 160 --workers 4 --fixed > "$ref/normal-fast.jsonl"
node scripts/compare-automove.mjs --baseline "$preRelay/mons-rules.js" \
  --candidate "$preRelay/mons-rules.js" --baseline-mode normal \
  --mode pro --offset 500 --pairs 160 --workers 10 --fixed > "$ref/pro-normal.jsonl"
mkdir -p "$preRelay/scripts" "$preRelay/dist"
cp scripts/check-automove-{defenses,finishes}.mjs "$preRelay/scripts/"
cp "$preRelay/"*.js "$preRelay/dist/"
ln -s "$PWD/test-data" "$preRelay/test-data"
node "$preRelay/scripts/check-automove-finishes.mjs"
node "$preRelay/scripts/check-automove-finishes.mjs" --live
node "$preRelay/scripts/check-automove-defenses.mjs" --baseline "$preFix/mons-rules.js"
node "$preRelay/scripts/check-automove-defenses.mjs" --baseline "$preFix/mons-rules.js" --live
```

The additional games from the review positions use the separate
`tactical-game.mjs` runner in the verification archive. It accepts the
current bundle, preceding bundle, mode and worker count as positional
arguments. We used three workers for each mode. The defensive
continuations use `defense-games.mjs` in the same archive, with the
same arguments and six workers per mode.

## v24 tactical follow-up

The results in this section use the build immediately before the
[latest fixes](#v24-scoring-and-defense-fixes). All three modes retained
their advantage over both earlier engines
with live deadlines. That build won **723 of 960 games (75.3%)**
against 0.4.13 and **711 of 960 (74.1%)** against v23. Each mode faced
the same mode in the other engine and won a majority with each color.

| Mode   | Against 0.4.13 | Win rate | Against v23 | Win rate |
| ------ | -------------: | -------: | ----------: | -------: |
| Fast   |         240–80 |    75.0% |      238–82 |    74.4% |
| Normal |         244–76 |    76.3% |      242–78 |    75.6% |
| Pro    |         239–81 |    74.7% |      231–89 |    72.2% |

We played both colors from 160 recorded starts per comparison. The
0.4.13 sample started at offset 320 and the v23 sample at offset 920.
Each included 155 Classic positions. In all six comparisons, an exact
two-sided sign test on pairs where one engine won both games gave
p < 0.001. The builds agreed on all 196,628 moves in replay. Live
results depend on hardware and load.

Against the [preceding v24 build](#v24-review-fixes), the result was
**480–480** with the clock fixed on 160 starts at offset 1080. Fast
went 161–159, Normal 160–160 and Pro 159–161. Swapping the engines
produced identical move sequences in 391 of 480 pairs. Each build won
both games in five pairs, and 470 split. These games support roughly
even overall strength. The tactical checks below show where the newer
build improves.

The only decisive Pro pair came from start 1177. Black's last mana
move on turn 18 changed from `l3,8;l2,8` to `l3,8;l2,9`. Neither
handoff lost to the Fast replies tested. White won the second line on
turn 23. When we placed both Pro builds at Black's later positions on
each line, they chose the same moves, including the turn 22 win on the
first line.

### Fixed-clock matches

With the clock fixed at zero, each mode played 0.4.13 from another
160 starts at offset 720. The layout comparison against v23 used
each initial board and every position after one legal first move.
That gave 18 pairs per layout and 216 pairs per mode. Every mode
won at least 24 of 36 games on each of the 12 layouts.

| Mode   | Against 0.4.13 | Win rate | Against v23 across layouts | Win rate |
| ------ | -------------: | -------: | -------------------------: | -------: |
| Fast   |         231–89 |    72.2% |                     371–61 |    85.9% |
| Normal |         252–68 |    78.8% |                     365–67 |    84.5% |
| Pro    |         232–88 |    72.5% |                     356–76 |    82.4% |

Using the same build on both sides, Normal beat Fast 189–131 and
Pro beat Normal 194–126. Both comparisons used 160 starts at offset 500.
The runner initially stopped at 350 moves in the Pro comparison.
We reran the same sample with a 1,400-move cap. All 31 completed pairs
reproduced exactly. At start 530, Normal won as Black after 484 moves
with no repeated position even when ignoring the turn number. All
5,776 games across the 17 comparisons reached a winner, and both builds
in each match agreed on all 644,725 moves during replay.

### What changed

On the six positions from the latest review, Fast, Normal and Pro went
from **4 of 18 to 18 of 18**. Another 14 positions cover related scoring
routes and a defensive handoff. Across all 20 positions the result
improved from 27 of 60 to 60 of 60 with both live and fixed clocks.

The [scoring tests](../tests/automove/scoring-routes.test.ts)
replay a legal win before asking the engine to find its own line.
The [defense tests](../tests/automove/defensive-turns.test.ts) play
through the handoff and try the opponent's winning reply.

- At starts 376 and 539 the Spirit needs time to approach. A later
  Spirit step tied for first gets a third of the remaining work. Other
  moves retain their usual share, leaving enough time for the Spirit
  after three tied Drainer steps at 1118. A Spirit on its base no longer
  gets credit for an immediate boost.
- At 576 and 292 the search can keep a scoring route when attacking an
  opposing carrier would waste time. At 359 an occupied pool removes
  the bonus for a double swap.
- At 511 Fast leaves more work for tactical search after checking
  complete defensive turns. At 507 a second search of a promising
  opponent reply can use work left over from other pools.

The [search limits](architecture.md#tactical-search) and public API
are unchanged. A pool retry still counts toward the combined limit of
3,072 work units. The production bundle reproduced all 54 saved v24
decisions in Node.js and JavaScriptCore. In Node.js all three modes
also passed the 7,201 recorded finishes and 90 last-move defenses
with both live and fixed clocks.

### Winning turns

We tested 329,607 distinct positions with a legal win on the current
turn. This set includes the earlier 297,170 development positions,
18,383 later match positions and 14,054 positions from variations and
additional games. A separate check added 31,474 positions by rotating
boards and swapping colors. We verified the rotated winning moves with
the rules engine before testing the search.

Each mode played until it won or the turn ended, starting a new search
after each move. The clock stayed fixed at zero and the normal work
limits applied.

| Mode   | Misses in 329,607 before | After | Misses in 31,474 rotations before | After |
| ------ | -----------------------: | ----: | --------------------------------: | ----: |
| Fast   |                       20 |     0 |                                 8 |     4 |
| Normal |                       20 |     0 |                                 8 |     4 |
| Pro    |                        8 |     0 |                                 4 |     3 |

Each mode retained every win found by the preceding v24 build. These
checks include development positions and related moves from the same
turn. They measure tactical coverage and cannot establish a win rate
against another player.

We kept the build unchanged throughout the 17 comparisons above.
Their winning turns contained 22,951 distinct positions. After excluding
the 16,458 already checked, we tested 6,493 more with the clock fixed,
including 6,272 from live matches. Fast missed seven wins, Normal three
and Pro two. Each mode missed exactly the same positions before and
after the fixes.

### Defending the last turn

We revisited 16,707 distinct positions from the losing side's final
turn in earlier matches. With the clock fixed, we compared each mode
against the preceding build. For changed handoffs, we tried the original
winning line, scoring searches from both builds and fresh Fast replies
until one won or the checks ran out. A defensive gain means that a
tested reply won against the previous move and none won against the
new move. These checks cannot rule out every possible reply.

| Mode   | Changed positions | Defensive gains | New losses |
| ------ | ----------------: | --------------: | ---------: |
| Fast   |               149 |              45 |          0 |
| Normal |                64 |              33 |          0 |
| Pro    |                62 |              38 |          0 |

### Time per suggestion

We ran two passes over 96 recorded starts at offset 532, alternating
the builds after 12 warm-ups per mode on each pass. No matches ran
during timing. The table uses all 192 measured calls per mode and build.

| Mode   | Previous mean | Current mean | Current p95 | Current maximum |
| ------ | ------------: | -----------: | ----------: | --------------: |
| Fast   |      18.97 ms |     18.74 ms |    26.10 ms |        35.95 ms |
| Normal |      59.08 ms |     58.68 ms |    75.76 ms |        98.57 ms |
| Pro    |     646.77 ms |    645.08 ms |   651.06 ms |       692.86 ms |

Fast and Normal finished within their deadlines. Pro checks the clock
in batches and reached or exceeded 650 ms on 165 calls, compared with
174 previously. Its slowest call at start 586 took 692.86 ms of wall
time and 398.91 ms of thread CPU time. The second pass peaked at
651.26 ms. In 16 more trials at start 586 per build, both builds chose
the same move every time. The current build peaked at 651.13 ms there.

### Reproducing the tactical follow-up

We used Node.js 26.14.0. The [comparison runner](../scripts/compare-automove.mjs)
embeds the shared module before hashing. The bundle used in this section has SHA-256
`133b62e2130564403c9def957a84c8808a7d7d3ab9ddad4538c9403613885ea5`.
Run the first block of [Reproducing v24](#reproducing-v24) from the
repository root, then run the commands below in the same Bash shell.

```sh
npm run build
compare_tactical_games() {
  local opponent=$1 offset=$2 total=$3 mode workers
  local fast=$4 normal=$5 pro=$6
  shift 6
  for mode in fast normal pro; do
    workers=${!mode}
    node scripts/compare-automove.mjs --baseline "$opponent/mons-rules.js" \
      --candidate "$preFix/mons-rules.js" \
      --offset "$offset" --pairs "$total" --mode "$mode" --workers "$workers" \
      "$@" > "$opponent/tactical-$mode-$offset.jsonl"
  done
}
compare_tactical_games "$ref/0.4.13" 320 160 5 7 10
compare_tactical_games "$ref/v23" 920 160 5 7 10
compare_tactical_games "$reviewed" 1080 160 4 6 12 --fixed
compare_tactical_games "$ref/0.4.13" 720 160 4 4 12 --fixed
compare_tactical_games "$ref/v23" 0 216 6 8 12 --fixed --openings
for mode in normal pro; do
  if [ "$mode" = normal ]; then
    lower=fast
    workers=4
  else
    lower=normal
    workers=12
  fi
  node scripts/compare-automove.mjs --baseline "$preFix/mons-rules.js" \
    --candidate "$preFix/mons-rules.js" --baseline-mode "$lower" --mode "$mode" \
    --offset 500 --pairs 160 --workers "$workers" --fixed > "$preFix/tier-$mode.jsonl"
done
```

These mode comparisons used a separate copy of the runner with a
repeated-position check. The current runner supports the same pairings
and allows up to 1,400 moves in a cross-mode match.

## v24 review fixes

These results predate the [tactical follow-up](#v24-tactical-follow-up).
The reviewed build won **735 of 960 live games (76.6%)** against
0.4.13. Fast, Normal and Pro each faced the same mode in the released
engine. Each pair used a single starting position with colors swapped.
The results cover 160 recorded positions at offset 900, including 155
Classic starts. The two builds agreed on all 93,389 moves during replay.

| Mode   | Won–lost | Win rate | 95% interval | Wins as White / Black | Pairs won / split / lost |
| ------ | -------: | -------: | -----------: | --------------------: | -----------------------: |
| Fast   |   250–70 |    78.1% |   73.5–82.8% |             129 / 121 |              99 / 52 / 9 |
| Normal |   242–78 |    75.6% |   71.6–79.7% |             125 / 117 |              84 / 74 / 2 |
| Pro    |   243–77 |    75.9% |   71.6–80.3% |             116 / 127 |              88 / 67 / 5 |

Against the [final v23 search](#v23-against-the-0413-search), the same
build won **693 of 960 live games (72.2%)**. This comparison used 160
other starts at offset 688, including 157 Classic starts. The builds
agreed on all 100,079 moves in replay.

| Mode   | Won–lost | Win rate | 95% interval | Wins as White / Black | Pairs won / split / lost |
| ------ | -------: | -------: | -----------: | --------------------: | -----------------------: |
| Fast   |  219–101 |    68.4% |   63.6–73.3% |             117 / 102 |             72 / 75 / 13 |
| Normal |   235–85 |    73.4% |   68.8–78.0% |             122 / 113 |              83 / 69 / 8 |
| Pro    |   239–81 |    74.7% |   70.2–79.2% |             129 / 110 |              86 / 67 / 7 |

The approximate 95% intervals use the sample standard error of the pair
scores (0, ½ or 1). An exact two-sided sign test excluding splits gave
p < 0.001 in all six comparisons. Live results depend on hardware and load.

### Results with the clock fixed

With `performance.now()` fixed at zero, the node ceilings control the search.
On 160 starts at offset 500, the reviewed build won 734 of 960 games
against 0.4.13. The builds agreed on all 91,032 moves in replay.

| Mode   | Won–lost | Win rate | Wins as White / Black | Pairs won / split / lost |
| ------ | -------: | -------: | --------------------: | -----------------------: |
| Fast   |   256–64 |    80.0% |             128 / 128 |             100 / 56 / 4 |
| Normal |   236–84 |    73.8% |             120 / 116 |              82 / 72 / 6 |
| Pro    |   242–78 |    75.6% |             122 / 120 |              91 / 60 / 9 |

We also compared the two v24 builds directly on 160 starts at offset 260. Swapping the engines produced identical move sequences in 438 of
480 pairs. The results show no clear change in overall playing strength
between these two builds. The scoring checks below identify specific
wins recovered by the fixes.

| Mode   | Reviewed build won–lost | Pairs won / split / lost | Identical pairs |
| ------ | ----------------------: | -----------------------: | --------------: |
| Fast   |                 160–160 |              4 / 152 / 4 |             136 |
| Normal |                 159–161 |              0 / 159 / 1 |             147 |
| Pro    |                 159–161 |              0 / 159 / 1 |             155 |

### Opening layouts

We compared the reviewed build with v23 on all 12 initial boards and
after each legal first move. This gives 216 starts and 432 games per
mode. Fast won 372–60 (86.1%), Normal won 366–66 (84.7%) and Pro won
356–76 (82.4%). Each mode won at least 24 of 36 games on every layout.
Related starts can converge to the same game, so the counts below
describe coverage of the layouts.

| Layout                | Fast wins | Normal wins | Pro wins |
| --------------------- | --------: | ----------: | -------: |
| Classic               |        30 |          30 |       30 |
| SwappedManaRows       |        30 |          24 |       31 |
| OffsetArcManaRows     |        32 |          33 |       30 |
| CenterSpokeManaRows   |        32 |          33 |       31 |
| AlternatingManaRows   |        28 |          30 |       30 |
| InnerWedgeManaRows    |        33 |          28 |       32 |
| OuterWedgeManaRows    |        35 |          33 |       31 |
| BentCenterManaRows    |        31 |          35 |       28 |
| OuterEdgeManaRows     |        34 |          27 |       24 |
| SplitFlankManaRows    |        33 |          29 |       30 |
| ForwardBridgeManaRows |        24 |          32 |       29 |
| CornerChainManaRows   |        30 |          32 |       30 |

### Comparing the modes directly

We played each side with the reviewed build, assigning a different
mode to each color and then swapping colors. With the clock fixed on
the 160 starts at offset 500, Normal beat Fast 192–128 (60.0%) and
Pro beat Normal 194–126 (60.6%). Normal swept 51 pairs and lost 19
against Fast. Pro swept 50 pairs and lost 16 against Normal. These
640 games are separate from the comparisons between versions.

Across the 17 comparisons we replayed all 637,662 moves in 5,776 games,
checking the events, board positions and winners.

### Scoring changes

All three modes now finish each of the five winning turns from the review.
That gives 15 wins in 15 attempts, up from one win before the fixes. The
result was the same with live deadlines and with the clock fixed at zero.
The [scoring tests](../tests/automove/scoring-routes.test.ts) first replay a
legal win and then require the engine to find its own win one suggestion at
a time. The winning line can change between calls.

- At recorded start 1346 and opening 71 the Drainer keeps its delivery route
  when the team lacks the steps to clear the Mystic's firing square. A
  separate test covers the useful detour where the Drainer drops the
  winning point beside the pool.
- At start 1448 an opposing Mystic blocks the regular mana step at the
  upper-right pool. The Drainer keeps a two-point load, and the Spirit
  helps it reach the upper-left pool.
- In a variation of opening 50 and a turn with three Spirit pushes, the
  search needs more time on a promising first move. It can now retry a
  pool using work left from the first passes. The
  [deadline test](../tests/automove/search-certificates.test.ts) interrupts
  the search before the three-push win and checks that the result stays
  below the winning score until the search verifies the line.

The [search limits](architecture.md#tactical-search) and public API are
unchanged. The four pools still share at most 3,072 units of work for a
current-turn win. Checking a winning reply still costs at most 768 units
per pool, including the retry.

### Winning turns

With the clock fixed, we checked 297,170 distinct positions with a known
win on the current turn. The first 284,293 combine the earlier development
set, match endings and legal variations. We also checked 12,878 positions
after rotating the board 180 degrees and swapping colors. One position
appears in both groups.

| Mode   | Misses before review | Misses after fixes |
| ------ | -------------------: | -----------------: |
| Fast   |                   30 |                  0 |
| Normal |                   24 |                  0 |
| Pro    |                   22 |                  0 |

We used these positions during development. The counts measure tactical
regressions and include related positions from the same turn. The search
is selective and can still miss wins elsewhere. In JavaScriptCore, the
production build matched all 54 [v24 decisions](../test-data/automove-decisions/v24/README.md)
and won all 7,201 recorded winning positions in each mode with a fixed clock.

In Node.js, all three modes also passed the [recorded finishes](../scripts/check-automove-finishes.mjs)
and [90 last-move defenses](../scripts/check-automove-defenses.mjs) with
both live and fixed clocks.

We kept the reviewed build unchanged during the matches. The winning
turns from all 5,776 games contained 22,738 distinct positions. After
excluding 4,355 already in the development set, we checked the other
18,383 with a fixed clock. These included 8,789 from live matches and
9,594 from fixed-clock matches. Each mode played every position, including
games won by other modes. Each retained every win the pre-fix build found.

| Mode   | Misses before review | Misses after fixes | Wins recovered |
| ------ | -------------------: | -----------------: | -------------: |
| Fast   |                   16 |                  5 |             11 |
| Normal |                   13 |                  4 |              9 |
| Pro    |                   11 |                  2 |              9 |

### Time per suggestion after the fixes

We timed the two v24 builds on 96 recorded starts at offset 532, after
12 warm-ups per mode. The builds alternated going first and no matches
ran during this check.

| Mode   | Before mean | After mean | After p95 | After maximum |
| ------ | ----------: | ---------: | --------: | ------------: |
| Fast   |    17.93 ms |   18.32 ms |  22.68 ms |      26.36 ms |
| Normal |    65.67 ms |   65.80 ms |  79.12 ms |      88.67 ms |
| Pro    |   645.96 ms |  644.77 ms | 650.96 ms |     651.43 ms |

Fast and Normal finished within their deadlines. Pro checks its clock
between batches of work. It reached or exceeded 650 ms on 81 of 96 calls
after the fixes and 83 before.

### Reproducing the review comparisons

We used Node.js 26.14.0. The [runner](../scripts/compare-automove.mjs)
embeds the shared rules module before hashing. The reviewed bundle has
SHA-256 `ed6a1b1f6fe28284c62c8b4e929cd5c9aca5aca728a701500d2bdf2ba324d179`.
Run the first block under [Reproducing v24](#reproducing-v24) to prepare
the reference builds. Then run these commands in the same shell.

```sh
compare_review_games() {
  node scripts/compare-automove.mjs --baseline "$1/mons-rules.js" --candidate "$reviewed/mons-rules.js" \
    --mode "$2" --offset "$3" --pairs 160 --workers "$4" "${@:5}"
}
for mode in fast normal pro; do
  case "$mode" in
    fast) workers=5 ;;
    normal) workers=7 ;;
    pro) workers=10 ;;
  esac
  compare_review_games "$ref/0.4.13" "$mode" 900 "$workers" > "$ref/release-live-$mode.jsonl"
  compare_review_games "$ref/v23" "$mode" 688 "$workers" > "$ref/v23-live-$mode.jsonl"
  case "$mode" in
    fast) workers=4 ;;
    normal) workers=6 ;;
    pro) workers=12 ;;
  esac
  compare_review_games "$ref/0.4.13" "$mode" 500 "$workers" --fixed > "$ref/release-fixed-$mode.jsonl"
  compare_review_games "$previous" "$mode" 260 "$workers" --fixed > "$ref/before-fixed-$mode.jsonl"
  if [ "$mode" = normal ]; then workers=4; fi
  node scripts/compare-automove.mjs --baseline "$ref/v23/mons-rules.js" --candidate "$reviewed/mons-rules.js" --mode "$mode" \
    --workers "$workers" --fixed --openings --pairs 216 > "$ref/layouts-$mode.jsonl"
done
```

For the direct mode comparisons we used the same runner with the reviewed
bundle on both sides, four workers, the clock fixed and 160 starts at
offset 500. We selected the lower mode when the baseline engine moved
and the higher mode when the candidate moved.

## v24 against the final v23 search

The comparisons in this section used the build before the review fixes.

The final search won **649 of 870 live games (74.6%)** against its predecessor.
The baseline is the final [v23 search](#v23-against-the-0413-search), including
the scoring fixes made after the v23 decisions were recorded. The public API and
search limits are unchanged.

| Mode   | Deadline | Work limit |
| ------ | -------: | ---------: |
| Fast   |    50 ms |     39,936 |
| Normal |   150 ms |    184,000 |
| Pro    |   650 ms |  2,000,000 |

### Final live comparison

We reserved the last 145 starts in the
[comparison runner](../scripts/compare-automove.mjs) for this check. We chose the settings
and completed the scoring fixes before playing these matches. Both versions
played each color once per start. Each comparison pairs the same mode in the two
builds. The 140 Classic positions dominate this sample. The opening comparison
below covers every layout.

| Mode   | Won–lost | Win rate | 95% interval | Wins as White / Black | Pairs won / split / lost |  Moves |
| ------ | -------: | -------: | -----------: | --------------------: | -----------------------: | -----: |
| Fast   |   209–81 |    72.1% |   67.4–76.8% |              112 / 97 |              70 / 69 / 6 | 30,263 |
| Normal |   233–57 |    80.3% |   76.1–84.6% |             122 / 111 |              90 / 53 / 2 | 29,530 |
| Pro    |   207–83 |    71.4% |   66.4–76.3% |              109 / 98 |              71 / 65 / 9 | 29,624 |

A pair win means v24 won with both colors. A split means each search won once. We
calculated approximate 95% intervals from the sample variance of the 145 pair
scores, giving each pair a score of 0, ½ or 1. A two-sided sign test on the pairs
won or lost gave p < 0.001 in each mode. These figures describe the sample. Live
results vary with hardware and load.

The two builds agreed on every move, event and resulting position in the
89,417-move replay. We also tested every distinct position from the winning turns
of these games with the clock fixed. Each search had to win by making its own
suggestions one at a time before handing over the turn.

| Mode   |  v23 finishes | Final finishes | Only v23 won | Only the final search won |
| ------ | ------------: | -------------: | -----------: | ------------------------: |
| Fast   | 3,992 / 3,999 |  3,997 / 3,999 |            1 |                         6 |
| Normal | 3,992 / 3,999 |  3,998 / 3,999 |            1 |                         7 |
| Pro    | 3,996 / 3,999 |  3,998 / 3,999 |            1 |                         3 |

At start 1448 after 147 moves in the Fast match, all three final modes missed a
winning Drainer delivery to the upper-left pool with a Spirit boost. All three
v23 modes found it. At start 1500 after 169 moves in the Normal match, both Fast
searches missed a win that the final Normal and Pro searches found. We left these
positions out of tuning.

### Fixed-clock comparison

With `performance.now()` fixed at zero, the work limits determine when each
search ends. Each mode played from 160 other recorded positions, including 155
Classic starts. We also compared the 12 initial boards and every legal first move
from each board. This adds 216 opening positions per mode. Related openings can
converge to the same game, so we report the opening results separately.

| Starts   | Mode   | Won–lost | Win rate | Wins as White / Black | Pairs won / split / lost |  Moves |
| -------- | ------ | -------: | -------: | --------------------: | -----------------------: | -----: |
| Recorded | Fast   |   227–93 |    70.9% |             117 / 110 |              72 / 83 / 5 | 34,267 |
| Recorded | Normal |   242–78 |    75.6% |             126 / 116 |              87 / 68 / 5 | 32,943 |
| Recorded | Pro    |  220–100 |    68.8% |             120 / 100 |             71 / 78 / 11 | 33,946 |
| Openings | Fast   |   372–60 |    86.1% |             181 / 191 |             161 / 50 / 5 | 61,945 |
| Openings | Normal |   366–66 |    84.7% |             200 / 166 |             153 / 60 / 3 | 59,682 |
| Openings | Pro    |   356–76 |    82.4% |             183 / 173 |             148 / 60 / 8 | 60,216 |

On the recorded positions, the final search won 689 of 960 games (71.8%). It also
won 1,094 of 1,296 opening games (84.4%). All three modes won at least 24 of 36
games on each layout. Each cell below counts wins out of 36. These groups are
small and include closely related starts.

<details>
<summary>Opening results by layout</summary>

| Layout                | Fast wins | Normal wins | Pro wins |
| --------------------- | --------: | ----------: | -------: |
| Classic               |        30 |          30 |       30 |
| SwappedManaRows       |        30 |          24 |       31 |
| OffsetArcManaRows     |        32 |          33 |       30 |
| CenterSpokeManaRows   |        32 |          34 |       31 |
| AlternatingManaRows   |        28 |          30 |       30 |
| InnerWedgeManaRows    |        33 |          28 |       32 |
| OuterWedgeManaRows    |        35 |          33 |       31 |
| BentCenterManaRows    |        31 |          35 |       28 |
| OuterEdgeManaRows     |        34 |          27 |       24 |
| SplitFlankManaRows    |        33 |          28 |       30 |
| ForwardBridgeManaRows |        24 |          32 |       29 |
| CornerChainManaRows   |        30 |          32 |       30 |

</details>

Across the nine final comparisons, the builds agreed on all 372,416 moves in
3,126 games. The 12,858 distinct positions on the winning turns include the 3,999
live positions above. With the clock fixed, the final search missed 7 wins in
Fast, 6 in Normal and 2 in Pro. The v23 search missed 27, 24 and 12,
respectively. Of the misses by the final search, v23 found 3 wins in Fast, 3 in
Normal and 2 in Pro.

### Comparisons within the final build

Each mode faces its own previous version in the comparisons above. To
compare the modes directly, we also played both colors from the 145
positions at offset 1,380 using the final build on both sides, with the
clock fixed. Normal won 188–102 (64.8%) against Fast. Pro won
175–115 (60.3%) against Normal. We counted these games separately.

### Why the moves changed

The [turn planner](architecture.md#planning-complete-turns) checks more distinct
first moves. It values available one- and two-point deliveries, development and
control of pickups. During development we fitted regularized logistic regressions
to turn endings from trial games to identify useful features, then tested changes
to the weights and search in paired games. The evaluator uses fixed arithmetic
during play.

The final search scored at least two points in 966 of 6,581 turns (14.7%) in the
fresh live matches, compared with 537 of 6,367 (8.4%) for v23. It scored
supermana 361 times, compared with 211 for v23.

The planner also tries the opponent's most recent winning reply against other
plans. It verifies that every move is legal and the sequence still wins before
rejecting a plan. If all its first choices lose, the planner can try blocking or
attacking along the winning route. In the
[defensive tests](../tests/automove/defensive-turns.test.ts), moving mana to
`l1,5` at start 685 prevents a Spirit from passing a pickup to a Drainer.

In 24 selected development positions, v24 avoided all 24 immediate losses in each
mode. We tried the recorded attack and fresh Fast replies from both builds with a
fixed clock. The v23 search missed 22 defenses in Fast, 14 in Normal and 8 in
Pro. These examples were selected for the tactics they exercise.

### Initial comparison and scoring follow-up

The [v24 manifest](../test-data/automove-decisions/v24/manifest.json) identifies
the initial comparison build. Before the follow-up it won 1,423 of 1,920 live
games (74.1%) against v23. We used both colors on 320 starts at offset 900,
including 309 Classic positions. Both builds agreed on all 204,225 moves during
replay.

| Mode   | Won–lost | Win rate | 95% interval | Wins as White / Black | Pairs won / split / lost |  Moves |
| ------ | -------: | -------: | -----------: | --------------------: | -----------------------: | -----: |
| Fast   |  471–169 |    73.6% |   70.3–76.9% |             239 / 232 |           168 / 135 / 17 | 70,380 |
| Normal |  486–154 |    75.9% |   72.9–79.0% |             242 / 244 |           176 / 134 / 10 | 66,519 |
| Pro    |  466–174 |    72.8% |   69.7–76.0% |             236 / 230 |           159 / 148 / 13 | 67,326 |

On the separate recorded sample with the clock fixed, the scoring follow-up
changed 17 of 960 game traces. Three outcomes moved in its favor and four went
the other way. We used the fresh live sample above to assess the final build.

Replaying the last turns of the first live matches exposed rare misses. The
[scoring tests](../tests/automove/scoring-routes.test.ts) cover the resulting
fixes, including cases found during a repeat comparison.

- At start 1126, the opposing Drainer blocks the pool but can accept loose mana.
  Exchanging friendly mana leaves a point for a Spirit assist and a regular step.
- At start 1110, the Spirit needs to push a blocker off its route to score at the
  far pool.
- Two endings at start 1211 illustrate different uses of two Spirit actions. In
  one, both pushes bring two-point mana to the Drainer. In the other, one assists
  loose mana and the other boosts the carrier.

The follow-up preserved all 54 fixed-clock decisions in the v24 corpus. In an
expanded development check, each mode finished all 270,229 distinct positions
with a known win in the current turn. These include all 7,201 recorded winning
positions, trial endings, color exchanges with 180-degree rotation, constructed
variations and all 8,821 winning-turn positions from the initial live comparison.
This is a regression check. The fresh sample above illustrates the limits of a
selective search.

The production bundle also matched all 54 decisions in JavaScriptCore. In both
Node.js and JavaScriptCore, each mode converted every one of the 7,201
winning-turn positions in the recorded games with the clock fixed. All three
modes also passed the 90 recorded last-move defense cases in Node.js with live
deadlines and with the clock fixed.

### Time per suggestion

We timed one public suggestion from each of 96 positions at offset 532. Each mode
warmed up on the preceding 12 positions. The builds alternated going first, with
no other comparison running.

| Mode   |  v23 mean | Final mean | Final p95 | Final maximum |
| ------ | --------: | ---------: | --------: | ------------: |
| Fast   |  14.49 ms |   15.17 ms |  18.46 ms |      21.12 ms |
| Normal |  60.00 ms |   54.73 ms |  66.88 ms |      79.87 ms |
| Pro    | 641.78 ms |  649.37 ms | 651.16 ms |     651.30 ms |

Fast and Normal finished inside their deadlines in this sample. Pro reached or
exceeded 650 ms on 94 of 96 calls in the final build and 83 in v23. The search
checks the clock between batches of work. The longest overrun in the final build
was 1.30 ms.

### Reproducing v24

These measurements used Node.js 26.14.0. The
[reference builder](../scripts/build-automove-references.mjs) reconstructs and verifies v23.
The comparison runner embeds the shared rules module before hashing each bundle.
The final v24 bundle has SHA-256
`b05abf3ccad914f4b9ad43cf122214e97d92cb34d8036b7c27dd0dbbdcaba17f`.

Run the command blocks in the same shell from the repository root with
dependencies installed. Reverse the [exchange change](archive/automove-evidence/v24-exchange.patch)
on a copy to reproduce the first build with all five fixes. Then
reverse the [five fixes](archive/automove-evidence/v24-five-fixes.patch)
to reproduce the relay build. Reverse the
[relay changes](archive/automove-evidence/v24-relays.patch) to reproduce
the build used in the scoring and defense checks.
Then reverse the [six fixes](archive/automove-evidence/v24-six-fixes.patch)
to reproduce the build used in the tactical follow-up. Reverse
the [tactical follow-up](archive/automove-evidence/v24-tactics.patch)
to reproduce the reviewed build. Reverse the
[review fixes](archive/automove-evidence/v24-review.patch) on another copy
to reconstruct the candidate used in this section.

```sh
ref=$(node scripts/build-automove-references.mjs)
build_automove_copy() {
  node_modules/.bin/esbuild "$1/src/entrypoints/mons-rules.ts" \
    "$1/src/entrypoints/rules.ts" --bundle --splitting --chunk-names=rules-core \
    --format=esm --platform=browser --target=es2022 --minify --keep-names \
    --legal-comments=none --outdir="$1"
}
five=$(mktemp -d target/automove-v24.XXXXXXXX)
cp -R src "$five/src"
git apply --reverse --no-index --directory="$five" \
  docs/archive/automove-evidence/v24-exchange.patch
build_automove_copy "$five"
relay=$(mktemp -d target/automove-v24.XXXXXXXX)
cp -R "$five/src" "$relay/src"
git apply --reverse --no-index --directory="$relay" \
  docs/archive/automove-evidence/v24-five-fixes.patch
build_automove_copy "$relay"
preRelay=$(mktemp -d target/automove-v24.XXXXXXXX)
cp -R "$relay/src" "$preRelay/src"
git apply --reverse --no-index --directory="$preRelay" \
  docs/archive/automove-evidence/v24-relays.patch
build_automove_copy "$preRelay"
preFix=$(mktemp -d target/automove-v24.XXXXXXXX)
cp -R "$preRelay/src" "$preFix/src"
git apply --reverse --no-index --directory="$preFix" \
  docs/archive/automove-evidence/v24-six-fixes.patch
build_automove_copy "$preFix"
reviewed=$(mktemp -d target/automove-v24.XXXXXXXX)
cp -R "$preFix/src" "$reviewed/src"
git apply --reverse --no-index --directory="$reviewed" \
  docs/archive/automove-evidence/v24-tactics.patch
build_automove_copy "$reviewed"
previous=$(mktemp -d target/automove-v24.XXXXXXXX)
cp -R "$reviewed/src" "$previous/src"
git apply --reverse --no-index --directory="$previous" \
  docs/archive/automove-evidence/v24-review.patch
build_automove_copy "$previous"
compare_automove_v24() {
  node scripts/compare-automove.mjs --baseline "$ref/v23/mons-rules.js" \
    --candidate "$previous/mons-rules.js" "$@"
}
```

```sh
compare_automove_v24 --mode fast --offset 1380 --pairs 145 --workers 5 > "$ref/live-fast.jsonl"
compare_automove_v24 --mode normal --offset 1380 --pairs 145 --workers 7 > "$ref/live-normal.jsonl"
compare_automove_v24 --mode pro --offset 1380 --pairs 145 --workers 10 > "$ref/live-pro.jsonl"
for mode in fast normal pro; do
  workers=3
  if [ "$mode" = pro ]; then workers=13; fi
  compare_automove_v24 --mode "$mode" --fixed --offset 1220 --pairs 160 --workers "$workers" \
    > "$ref/fixed-$mode.jsonl"
  compare_automove_v24 --mode "$mode" --fixed --openings --pairs 216 --workers "$workers" \
    > "$ref/openings-$mode.jsonl"
done
```

To reproduce the initial comparison, also reverse the
[scoring follow-up](archive/automove-evidence/v24-follow-up.patch) in a copy of the
pre-review sources.

```sh
initial=$(mktemp -d target/automove-v24.XXXXXXXX)
cp -R "$previous/src" "$initial/src"
git apply --reverse --no-index --directory="$initial" \
  docs/archive/automove-evidence/v24-follow-up.patch
build_automove_copy "$initial"
for mode in fast normal pro; do
  case "$mode" in
    fast) workers=5 ;;
    normal) workers=7 ;;
    pro) workers=10 ;;
  esac
  node scripts/compare-automove.mjs --baseline "$ref/v23/mons-rules.js" \
    --candidate "$initial/mons-rules.js" --mode "$mode" --offset 900 \
    --pairs 320 --workers "$workers" > "$initial/live-$mode.jsonl"
done
```

## v23 against the 0.4.13 search

The baseline is commit `1d55885d03b2406704723d6a315342776e69a8b3`, which
includes the scoring and defense fixes that followed v22. The
[v23 manifest](../test-data/automove-decisions/v23/manifest.json) identifies
the initial comparison build. The subsequent scoring fixes retained all
54 decisions. Both revisions use the original API, deadlines and work limits.

### Final live comparison

The final search won 139 of 240 games against 0.4.13. Each mode played
both colors from the same 40 starts at offset 556. The comparison used
Node.js 26.14.0 with three Fast, three Normal and ten Pro workers.

| Mode   | Won–lost | Win rate | Wins as White / Black | Pairs won / split / lost | Moves |
| ------ | -------: | -------: | --------------------: | -----------------------: | ----: |
| Fast   |    49–31 |    61.3% |               26 / 23 |              14 / 21 / 5 | 6,988 |
| Normal |    46–34 |    57.5% |               25 / 21 |              11 / 24 / 5 | 7,487 |
| Pro    |    44–36 |    55.0% |               20 / 24 |              11 / 22 / 7 | 7,914 |

Both builds agreed on all 22,389 moves during replay. With the clock fixed,
each mode finished every one of the 1,087 distinct winning-turn positions.
The sample includes 38 Classic and two AlternatingManaRows starts. These
positions also featured in the follow-up below, and one informed a scoring
fix. The small number of decisive pairs limits the precision of each
win-rate estimate. Live results can vary with load.

After the matches stopped, we timed one public suggestion from each
of 24 positions at offset 532, alternating which build went first.
Each build warmed up on the six preceding positions in each mode.
The additional planning took more time. All calls in this sample
finished within their cooperative deadlines.

| Mode   | Baseline mean | Final mean | Final p95 | Deadline |
| ------ | ------------: | ---------: | --------: | -------: |
| Fast   |       9.81 ms |   12.14 ms |  15.65 ms |    50 ms |
| Normal |      37.02 ms |   49.28 ms |  55.70 ms |   150 ms |
| Pro    |     409.13 ms |  520.40 ms | 602.11 ms |   650 ms |

### Follow-up on scoring routes

In the fixed-clock matches below, two different winning turns from start
754 exposed a gap. In the first, Fast and Normal overlooked a line the
baseline found. Black can use the Spirit to force an exchange, pick up
the dropped mana and return to the upper-left pool. A regular mana move
at the upper-right pool wins. In the second, the Demon must vacate the
upper-right pool while the Drainer is making its delivery. Both Fast
builds missed that win.

After fixing both routes, we compared the new build against 0.4.13
from 40 more starts at offset 556 with live deadlines. The results
were 48–32 in Fast, 46–34 in Normal and 45–35 in Pro. In one of the
Pro games, at start 570, neither Fast build could repeat the winning
turn. A Demon on the diagonal blocks the Spirit's only landing square
for a mana assist. The Drainer can pick up the mana instead and reach
the pool with a boost.

The [scoring tests](../tests/automove/scoring-routes.test.ts) now require
all three modes to finish all three turns. The final search also won
from all 7,463 distinct positions in a fixed-clock check combining that
test suite with the winning turns from both comparisons, including the
fixed-clock games and initial layouts. These checks include positions
used in development.

The final bundle has SHA-256
`ed0e426ee94f06d238e6656238052a36de866fc5aec09b526a69dce9be4f6ad8`.

### Initial v23 live matches

The revised search won 348 of 576 games. Each mode played the previous
build of the same mode from 96 starts at offset 800, swapping colors at
each start. Neither the candidate selection matches nor the analysis of
earlier engine matches used these starts. Of the 96 positions, 95 were
Classic and one was OffsetArcManaRows.

| Mode   | Won–lost | Win rate | Wins as White / Black | Pairs won / split / lost | One-sided p |  Moves |
| ------ | -------: | -------: | --------------------: | -----------------------: | ----------: | -----: |
| Fast   |   113–79 |    58.9% |               61 / 52 |             29 / 55 / 12 |     0.00575 | 18,956 |
| Normal |   114–78 |    59.4% |               60 / 54 |             30 / 54 / 12 |     0.00396 | 18,824 |
| Pro    |   121–71 |    63.0% |               59 / 62 |              34 / 53 / 9 |   0.0000851 | 19,954 |

We used Node.js 26.14.0 with 50, 150 and 650 ms deadlines, respectively.
The runs used four Fast, four Normal and twelve Pro workers. Matches
and other checks overlapped, so scheduling can affect live results.
The paired sign tests exclude splits and have no adjustment for multiple
tests. These results compare revisions within a mode. They cannot rank
the modes against one another.

Separate replay through both builds checked all 57,734 moves, including
the events, resulting FENs and winners. With the clock fixed, all three
modes won on the current turn from each of the 2,544 distinct positions
on the winning turns of these games.

The revised search attacked more Angels and Drainers. For example,
in Fast it knocked out 264 Angels and 274 Drainers. The baseline knocked
out 143 Angels and 155 Drainers. The two sides picked up 69 and five
potions, respectively. These observations describe play in this sample.
They do not isolate the effect of any one change.

Starting from each of the 12 initial layouts and playing both colors
with the clock fixed gave 14–10 in Fast, 16–8 in Normal and 18–6 in Pro.
One pair per layout is a coverage check with little evidence for the
strength of either build on any one variant.

### Initial v23 fixed-clock matches

With `performance.now()` fixed at zero, both builds could use the full
work limit for their mode. Each mode started with 24 pairs at offset 700.
After Fast went 23–25 with 17 split pairs, we extended the Fast
and Normal samples to 96 pairs. We also repeated the live starts in
Fast and tried the next 120 positions. These are exploratory comparisons.

| Mode   | Offset | Starts | Won–lost | Pairs won / split / lost |  Moves |
| ------ | -----: | -----: | -------: | -----------------------: | -----: |
| Fast   |    700 |     96 |    96–96 |             19 / 58 / 19 | 17,919 |
| Fast   |    800 |     96 |   113–79 |             32 / 49 / 15 | 18,914 |
| Fast   |    896 |    120 |   144–96 |             41 / 62 / 17 | 24,308 |
| Normal |    700 |     96 |   107–85 |             24 / 59 / 13 | 19,055 |
| Pro    |    700 |     24 |    31–17 |               9 / 13 / 2 |  4,536 |

Fast won 353 games and lost 271 across the three ranges. On the repeated
live starts, 140 of 192 games had identical moves and 182 had the same
winner. The two runs on those starts are correlated. Pro had only 11
decisive pairs in the fixed-clock check.

### Attack preparation

The [turn planner](architecture.md#planning-complete-turns) gives more
credit to positions where a mon can reach an attack square before the turn
ends. It also values the ability to use the regular action later in the
turn and compares both sides' access to bombs and potions.

In development, applying the higher resource values to every position
delayed several Fast defenses and cost Normal a two-point delivery in
game 265. The final version keeps the tactical evaluation unchanged.
Once the players have scored three points between them, the planner
uses the new bonuses only with the regular action available and both
scores below four.

Two [regression positions](../tests/automove/defensive-turns.test.ts)
show how this changes play with the clock fixed. At paired start 101,
White's Mystic can pick up a bomb on the right edge and attack the guarded
Drainer carrying supermana. Fast missed this capture before. All three
modes find it now. In a development game from start 325, White has a
potion and a one-point mana move. Both builds score the point. Only the
new build also removes the Angel and the supermana carrier in all three
modes.

All three modes finished all 7,201 recorded winning positions from
1,527 complete games and passed the 90 last-move defense cases, both
with the clock fixed and under live deadlines. Each defense faced the
recorded reply and a fresh fixed-clock Fast attack. These are regression
checks on known positions.

### Reproducing the matches

The [reference builder](../scripts/build-automove-references.mjs) reconstructs
the final v23 search from the [archived changes](archive/automove-evidence/v23.patch).
The comparison runner embeds the shared rules module before hashing the
bundles. To run a fixed-clock sample, add `--fixed` and set the offset and
pair count to the corresponding range.

```sh
versions=$(node scripts/build-automove-references.mjs)
ref="$versions/0.4.13"
for mode in fast normal pro; do
  workers=3
  if [ "$mode" = pro ]; then workers=10; fi
  node scripts/compare-automove.mjs --baseline "$ref/mons-rules.js" \
    --candidate "$versions/v23/mons-rules.js" \
    --mode "$mode" --offset 556 --pairs 40 --workers "$workers" \
    > "$ref/live-$mode.jsonl"
done
```

## Follow-up to v22

The revised search retains all 54 fixed-clock [v22 decisions](../test-data/automove-decisions/v22/README.md)
and the same deadlines and work limits. The revised build checks more
[defensive plans and replies](architecture.md#planning-complete-turns)
and recognizes more ways to score this turn. The comparison runner gives
the bundle the SHA-256 digest
`d307b30b4310f4238b086c987f696e61b99f79f30062652b08d9d2662c0f48ed`.

### Final scoring and defense checks

The previous build, with digest
`67300a51f599c881e98fa2ff96217c10a6796e97499f5b2c4af6bd1f9a99ff57`,
missed 63 wins that v21 finished on the same turn and allowed four
winning replies that v21 avoided. These 67 cases covered 65 distinct
positions. Many differed by a single move. The revised search passed all
67 through the public API with the clock fixed.

At paired start 1037, seven pushes on the guarding Angel used the entire
768-unit search for the upper-right pool. One step with the Spirit lets
it push the occupant directly. At start 1024, the Drainer already holds
both points needed to win. Moving the Mystic to `l9,5` lets it remove
the Demon on the diagonal to the pool. All three modes also find the
defense from the other side by protecting the Demon with the Angel.

In game 279 the Demon has to leave the pool. The Spirit can either
push the opposing carrier onto the vacated pool or clear a square for
the Demon and let a regular mana move score. The
[scoring tests](../tests/automove/scoring-routes.test.ts) exercise all
23 final mana choices in each of six variations.

Starting after 120 moves in that game, we enumerated 28,822,877 legal
ways for Black to finish the turn. They led to 1,127,685 distinct
positions. We replayed a winning reply for White in each position through
the public API. With the clock fixed, Fast, Normal and Pro each found a
win in every position, making one suggestion at a time.

At paired start 1220, Fast used to find a possible defense with only
159 of 39,936 work units left. It could not finish checking the reply.
It now checks exposed mana first and discounts swaps that leave identical
mana as close to a pool or closer. Fast finishes the check in 21,489
units, or 20,313 with the board rotated and colors exchanged. The
[defense tests](../tests/automove/defensive-turns.test.ts) require it
to finish before the eleventh Fast clock check in both orientations.
Game 102 covers the useful exchange that moves loose mana farther from
the pool.

We played the 49 defensive positions and repeated them with the board
rotated and the colors exchanged. After removing duplicate FENs, that
left 95 positions per mode. All 285 choices escaped the recorded reply
and a fresh Fast attack. A separate search checked the 186 distinct
handoffs using the v21 move generator, skipping duplicate states and
pruning when even an optimistic score fell short. It visited 50,456,376
states without finding a winning reply or reaching its work limit.
This check covers only the opponent's next turn.

The wider scoring check included 2,658,706 earlier positions, 171,675
new variations and 7,196 positions from earlier comparison games.
We also replayed the game 279 positions and three smaller samples.
All 12,265,296 trials ended in a win on the same turn. Preview and replay
agreed on all 53,220,910 suggestions. The samples overlap and include
positions used to develop the search.

With live deadlines, each mode converted all 295 scoring positions
and defended all 95 positions in the targeted checks. All 5,476
suggestions matched the fixed-clock choices. We also checked every
position on the winning turns of the 1,518 matches reported below.
With the clock fixed, all three modes won from each of those 7,191
distinct positions.

After the matches stopped, we replayed the earlier live timing sample
of 198,126 scoring positions per mode. All 594,378 trials ended in a win.
None of the 2,570,139 suggestions reached its deadline in this run.
The longest calls took 18.11 ms in Fast, 37.48 ms in Normal and 465.84 ms
in Pro. These measurements cover scoring positions on one machine.
The deadlines are cooperative and calls can run longer under load.

### Live matches after the fixes

We played v21 from 64 starts at offset 1,200, swapping colors at each
start. These positions were part of the original v22 live sample. Of
the 64 starts, 63 used the Classic layout. The revised search won 259 of
384 games. Both builds agreed on all 29,958 moves during replay.

| Mode   | Won–lost | Win rate | Pairs won / split / lost | Workers |  Moves |
| ------ | -------: | -------: | -----------------------: | ------: | -----: |
| Fast   |    85–43 |    66.4% |              28 / 29 / 7 |       3 |  9,441 |
| Normal |    88–40 |    68.8% |              26 / 36 / 2 |       4 |  9,873 |
| Pro    |    86–42 |    67.2% |              25 / 36 / 3 |       6 | 10,644 |

The comparison used the usual 50, 150 and 650 ms deadlines. Other
validation ran during part of the comparison. Live results depend
on machine load. Games against v21 do not rank the three modes
against each other.

### Fixed-clock matches after the fixes

We repeated the comparison against v21 on the same 125 starts at
offset 1,400 with the clock fixed at zero. The search used its usual
work limits and played both colors. Both builds replayed all 60,053 moves
with matching events, positions and winners.

| Mode   | Won–lost | Win rate | Pairs won / split / lost |  Moves |
| ------ | -------: | -------: | -----------------------: | -----: |
| Fast   |   166–84 |    66.4% |             52 / 62 / 11 | 19,169 |
| Normal |   159–91 |    63.6% |             50 / 59 / 16 | 19,523 |
| Pro    |   167–83 |    66.8% |             55 / 57 / 13 | 21,361 |

The revised search won 492 of 750 games against v21. On the same starts
v22 won 477. Fast gained three wins, Normal four and Pro eight.
We used these positions during development, so the results give no
independent estimate for new positions.

We also played the revised search directly against the archived v22 build
with the clock fixed. The 64 starts at offset 1,016 came from the
development set. Both builds agreed on all 33,340 moves during replay.

| Mode   | Won–lost | Pairs won / split / lost |  Moves |
| ------ | -------: | -----------------------: | -----: |
| Fast   |    74–54 |              12 / 50 / 2 | 10,114 |
| Normal |    78–50 |              16 / 46 / 2 | 11,411 |
| Pro    |    65–63 |               9 / 47 / 8 | 11,815 |

The revised search won 217 games and lost 167. The engines split
143 of 192 pairs. Pro won 9 pairs outright and lost 8.
The small number of decisive pairs limits what we can conclude about
Pro's overall strength relative to v22.

## Development checks before the final fixes

The following checks describe the earlier build with digest
`67300a51f599c881e98fa2ff96217c10a6796e97499f5b2c4af6bd1f9a99ff57`.
They include positions used to tune that build.

In game 941, Fast checks beyond its first 20 plans when each allows
an immediate loss. It finds the defense `l8,3;l7,4` after 10,183 of 39,936
work units. In game 744, all modes move the exposed mana to `l6,3` to
prevent a two-point steal followed by a regular mana step.

All modes keep a win played out on the current turn even if the
search pruned other options. They continue planning when a tactical search
appears to win but crosses a turn boundary where the opponent could play
mana early.

### Defending the last move

We replayed each game up to the move before its final turn. In 1,268
positions, the player could choose between at least two regular mana moves
and every available move handed over the turn without a winner. For each
choice we tried the recorded winning line. If that failed, the revised
Fast search tried to win the turn with its clock fixed at zero.

The earlier sample included three forced losses. An independent search
found a winning reply to every move in games 138, 636 and 1138. The
[regression tests](../tests/corpora/automove-decisions.test.ts) now require
all three modes to win from the opponent's side after each of those 58
handoffs. We excluded these games from the defense count.

The [defense check](../scripts/check-automove-defenses.mjs) fixes the sample
at the remaining 90 positions. Each has a recorded loss and at least one
move that escaped both reply checks. The table counts how often each build
passed both checks with the clock fixed. The attacking side used the
revised Fast search against both builds.

| Mode   |     v22 | After fixes |
| ------ | ------: | ----------: |
| Fast   | 71 / 90 |     90 / 90 |
| Normal | 77 / 90 |     90 / 90 |
| Pro    | 76 / 90 |     90 / 90 |

With live deadlines for the defender, the revised search also passed
both reply checks in all 90 positions in each mode.

In game 1290, moving mana to `l2,8` lets the Spirit push it twice to score.
The revised search recognizes that threat even when another mana of the
same value appears first on the board.

Across the three modes the revised search chose 139 distinct handoffs.
We also searched for a win after each of them without using automove's
move priorities. This check tried generated moves until the turn ended,
skipping repeated positions and stopping when even an optimistic count
of reachable points fell short. It found no winning replies. These
positions informed development, and the checks can still miss a win.

The [timeout tests](../tests/automove/turn-search.test.ts) include game 1057.
Moving the exposed mana from `l0,8` to `l1,7` stops a four-point reply.
In a variation of paired start 1026, Fast used to exhaust its budget before
checking a defense. Trying the last winning pool first lets it move mana
out of reach even when interrupted after 14,336 work units. The tests
replay the losing continuation against both choices.

### Defending earlier in the turn

We also checked 2,500 positions per mode, starting two moves before the
last turn. The sample included 1,505 recorded games and 995 paired games.
For this check we compared against the intermediate build that already
had the last-move fixes, with bundle digest
`ea26a2c50d31fa67872302e369f4f256b6736c67e2ee0b1a0ab1e85395368e45`.

The revised search defended positions that the intermediate build lost in
29 Fast cases, 26 Normal cases and 13 Pro cases. For each defense we
tried the recorded reply, the reply that beat the intermediate build and a
new Fast search. The 68 defenses led to 50 distinct handoffs. The
independent search found no winning reply to any of them.

In ten positions the intermediate build chose a losing first move and
v21 found a defense that passed the independent reply check. Across those
ten moves, all 820 legal continuations allowed an immediate winning reply.
The [regression tests](../tests/automove/defensive-turns.test.ts) play out
each defense in all three modes and try both a recorded reply and a fresh
Fast search. The revised search avoided the losing move in all 30 cases.
Its choices led to 18 distinct positions. The independent check visited
1,804,392 positions across the 30 searches and found no win.

In game 252, two plans with similar evaluations start with different
moves. Keeping both lets Fast find the defense. In game 711, every
retained plan loses. Fast now finds `l6,5;l6,4` in 13,463 work units by
looking for ways to move the threatened mana. In game 1133, resuming
the tactical search finds `l0,10;l1,9` even when Fast is interrupted
after 18,432 work units. In game 446,
blocking the first attack at `l9,9` still permits a Spirit exchange.
All modes block both attacks with `l8,8;l8,9`.

In game 803, a Demon step to `l7,3` blocks the Drainer's route after
White moves mana out of reach. Testing blocks beside multiple mana
lets Fast find that defense in 16,504 work units. The tests also cover
five earlier positions from paired games. In start 1503 the defender
can reach the Spirit with a Demon. In start 1018 the opposing Drainer
wakes next turn, so taking the exposed mana near the pool matters.
Playing all five positions in all three modes produced another 14
distinct handoffs. The separate search found no win in 5,632,421
positions visited across those handoffs.

The one apparent new loss in the 2,500-position Pro sample was a forced
loss in both builds.
After 70 plies in game 1504, all 693 ways to finish White's turn allow
Black to win. We verified a winning reply to each by replay.
The revised search finds a win from all 693 handoffs in every mode.
The [three regression cases](../tests/corpora/automove-decisions.test.ts)
require Black to get past a blocker with a sideways push or move the
ally on the pool out of the Spirit's way.

### Defending with three recorded moves left

The next check started three moves before the winning turn in 3,095
positions per mode. It included recorded games and paired matches. The
previous revision allowed a winning reply that v21 avoided in ten cases
across eight boards. Five of those boards had no defense left after the
first move chosen by that revision. We replayed a winning reply to each
of the 2,061 legal continuations after those moves.

The [defense tests](../tests/automove/defensive-turns.test.ts) now play
all eight boards in all three modes. All 24 choices escaped the recorded
reply and a fresh Fast search. The independent search checked the 13
distinct handoffs, visiting 7,898,909 positions without finding a win.

In game 691, Fast spends 12,290 work units to find a Mystic step
followed by a potion-funded attack on the Spirit. In game 665, it finds
the two-step Demon block on the pool in 15,180 units. At paired start
1036, taking the mana at `l7,4` stops a delivery by a Drainer that wakes
next turn. At start 1043, recognizing a Mystic attack on a blocker lets
the defender avoid leaving the Drainer a clear route to the pool.

The tests also cover a defense from the beginning of White's turn at
paired start 1470 after 37 plies. All modes block the pool with
`l10,1;l10,0`, move the Spirit to `l8,5` and push Black's Drainer
to `l7,2`. The separate search found no winning reply to any of the
three completed turns.

We also started four moves before the winning turn in 3,071 positions
per mode. We checked whether v21 could win or escape both the recorded
reply and a fresh Fast attack. The revised search passed those checks
in all 139 such positions in Fast, 174 in Normal and 254 in Pro.

At paired start 1063 after 46 plies, the Spirit needs both
remaining steps to reach `l4,7`. Pushing the mana from `l2,9` to
`l3,8` leaves Black too few steps to score at both pools. Fast finds
the approach in 12,668 work units. At start 1520 the Spirit can use
three steps to occupy the pool before the opposing carrier scores.
In game 548 the opposing Drainer already occupies the pool. The Spirit
can instead reach `l2,8` in three steps to block the opponent's push.

At start 1073 after 83 plies, we enumerated 11,291 legal ways to finish
White's turn through the public API. We replayed a winning reply against
11,249. The other 42 led to 21 distinct positions. A separate search
visited 3,572,936 states without finding a win. All 42 continuations move
the Mystic to `l1,9`, blocking the approach to the pool. The defense
tests cover the block and the [scoring tests](../tests/automove/scoring-routes.test.ts)
cover three other positions where Black can still reach supermana.
In those positions the Drainer can move to `l3,6` to receive a boost.
Moving to `l2,6` instead leaves both short routes to the pickup blocked.

At paired start 1438, moving White's mana still leaves the Spirit a
winning push. Black can stop it by walking the Demon to `l6,8` and
attacking the Spirit. All three modes now find the attack, including
when the board is rotated and the colors exchanged. At start 1485 the
opposing Drainer is still asleep. Keeping the option to move threatened
mana lets Black stop the reply there as well.

Across the defense checks we selected 40 boards and repeated each with
the colors exchanged and the board rotated. All three modes escaped
the recorded reply and a fresh Fast search in all 240 trials. The choices
led to 152 distinct handoffs. The independent search visited 45,273,707
states without finding a winning reply or reaching its work limit.
This set includes positions used to develop the fixes.

### Recorded winning turns

We started at every position before a recorded move in the last turn of
each of the 1,527 [complete games](../test-data/complete-games/v1/README.md).
Each build chose one move at a time until the player won or the turn ended.
The counts were the same with live deadlines and with the clock fixed at zero.

| Mode   | Turn starts at review | Turn starts after fixes | All positions at review | All positions after fixes |
| ------ | --------------------: | ----------------------: | ----------------------: | ------------------------: |
| Fast   |         1,520 / 1,527 |           1,527 / 1,527 |           7,187 / 7,201 |             7,201 / 7,201 |
| Normal |         1,520 / 1,527 |           1,527 / 1,527 |           7,187 / 7,201 |             7,201 / 7,201 |
| Pro    |         1,521 / 1,527 |           1,527 / 1,527 |           7,192 / 7,201 |             7,201 / 7,201 |

The full set includes the turn starts. Positions in the same turn overlap,
and these games informed the search changes. This measures regression
coverage. The search can still miss winning moves in other positions.

Games 945 and 1361 combine scoring at two pools. Game 1228 needs an ally
to make way for the Spirit. In game 1327 the Angel collects the potion for
a second push. Partway through game 1356, the Mystic can remove the Angel
guarding the pool before attacking its occupant.

The [targeted tests](../tests/automove/suggestion.test.ts) also cover
positions from earlier matches. They include dropping friendly mana beside
a pool while picking up the next delivery, removing a blocker on the way
to a pickup, and using a Spirit to set up a score in each of two corners.
The [recorded-game tests](../tests/corpora/automove-decisions.test.ts)
vary the last move before the winning turn in games 662 and 1244. Both
require saving two Spirit actions while the Drainer walks to the pool.
In game 462 a boost instead frees enough steps for a second score.
Game 980 needs the Drainer and Spirit to deliver different mana.

Varying the next input during winning turns exposed eight missed wins
in Fast and one in Normal across 203,544 distinct positions. The revised
search wins all nine cases. In six, an exchange forces the opposing
Drainer to drop friendly mana within reach. In game 541, both Fast and
Normal now move the Spirit before the Drainer uses the last available
step. In the remaining case Fast picks up a potion to restore a spent
action.

Another check varied an input at least three moves before the last turn
and replayed the rest of the game. We kept 198,202 distinct positions
with at least three moves left in a legal winning line. The previous
revision missed 148 in Fast, 57 in Normal and 13 in Pro. Of these, v21
won 90, 18 and one respectively. The [scoring tests](../tests/automove/scoring-routes.test.ts)
reconstruct all 105 distinct positions behind those 109 regressions and
play each in all three modes. The fixes include exchanging supermana
for another two-point pickup, moving an ally off a delivery route and
saving a Spirit action when pushing one blocker would leave another
in the way.

At paired start 1048, the Drainer already carries two points. Pushing
loose mana first leaves it a step short. Saving the Spirit action for
the Drainer allows the win at `l10,10`. Recognizing that reply also
changes Black's defense. Fast picks up a bomb with the Angel and uses
it against the carrier.

In game 212 after 125 plies, an apparent defense still lost to a second
Spirit push. We replayed a winning reply to all 648,895 legal ways for
White to finish the turn. They led to 117,425 distinct positions. With
the clock fixed, all three modes won from every one of those positions.
In one variation Black can walk the Drainer to the pool, push an opposing
Demon out of the way and use the saved action to set up the last point.
Game 998 needs a different follow-up. The Drainer scores at `l10,0`
and the Spirit uses two pushes toward `l10,10`.

The packed move generator produced the same 5,465,573 moves, in the same
order and with the same priorities as the reviewed build. The check used
the 12 initial layouts and the positions before all 169,480 recorded moves.

To check a local build, run the [endgame check](../scripts/check-automove-finishes.mjs)
from the repository root. It verifies the source position, preview and replay
for every suggestion. The live run uses the usual cooperative deadlines.

```sh
npm run build
node scripts/check-automove-finishes.mjs
node scripts/check-automove-finishes.mjs --live
node scripts/check-automove-defenses.mjs
node scripts/check-automove-defenses.mjs --live
```

### Additional checks during development

We also used positions from local match logs, varied moves before and
during the winning turn, and rotated boards with colors exchanged.
We kept positions with a legal winning line and counted each FEN once.
With the clock fixed, each mode won on the same turn in all 2,658,706
positions. Preview and replay agreed on all 34,607,953 suggestions.

With live deadlines we replayed 119 winning positions and 40 defensive
positions per mode. All 2,448 suggestions matched the fixed-clock moves.
One Pro call took 650.48 ms against its 650 ms cooperative deadline. It
retained the same defense in the variation of paired start 1018.

The previous revision, with bundle digest
`700f254a8ad208786ab2477957dd7e80e5cd0b8574ce5d05b713ef8913e3f798`,
showed how machine load can affect live choices. In 198,126 positions
per mode with other matches running, Fast missed seven wins. Each first
divergence matched the fallback from an immediate timeout. Normal and Pro
finished every win. With the matches stopped, all three modes finished
every win in that sample.

We reran those 198,126 positions per mode on the revised build with
live clocks, one mode at a time, after stopping the match comparisons.
All 594,378 trials ended in a win on the same turn. Across 2,570,139
suggestions, 13 calls reached or exceeded the deadline. All were in
Fast, which made 856,719 suggestions. The longest Fast call took
237.27 ms. The clock measures elapsed time, including any pauses between
deadline checks.

We repeated the Fast sample while also measuring process CPU time.
Nine of 856,720 calls exceeded 50 ms. Each used less than 1 ms of CPU
time. One returned a different move in game 628, and Fast still won
that turn. All 198,126 positions ended in wins. Retrying those nine
positions eight times each reproduced the fixed-clock move and the win
on all 72 attempts.

The samples overlap with the recorded games and include positions used
to tune the search.

## v22 against v21

We compared the [v22 production build](../test-data/automove-decisions/v22/manifest.json)
with commit `09891432ace38bd759053b72214ad07f3e0b4e52` using Node.js 26.14.0.
The two builds had byte-identical shared rules modules. Both used
`Game.suggestMove` with the original 50, 150 and 650 ms deadlines.

### Live deadlines

Each engine played both colors from 320 positions. The table counts wins
and losses for v22. A pair win means winning with both colors. Each split
gives one win to each engine.

| Mode   | Won–lost | Win rate | As White | As Black | Pairs won / split / lost | One-sided p |  Moves |
| ------ | -------: | -------: | -------: | -------: | -----------------------: | ----------: | -----: |
| Fast   |  420–220 |    65.6% |  216–104 |  204–116 |           126 / 168 / 26 |    3.01e-17 | 49,180 |
| Normal |  418–222 |    65.3% |  211–109 |  207–113 |           122 / 174 / 24 |    2.66e-17 | 50,414 |
| Pro    |  382–258 |    59.7% |  198–122 |  184–136 |           101 / 180 / 39 |     8.03e-8 | 51,659 |

### Fixed clock

For another 125 positions we fixed `performance.now()` at zero. Fast, Normal
and Pro could use up to 39,936, 184,000 and 2,000,000 work units, respectively.

| Mode   | Won–lost | Win rate | As White | As Black | Pairs won / split / lost | One-sided p |  Moves |
| ------ | -------: | -------: | -------: | -------: | -----------------------: | ----------: | -----: |
| Fast   |   163–87 |    65.2% |    84–41 |    79–46 |             52 / 59 / 14 |     1.41e-6 | 18,828 |
| Normal |   155–95 |    62.0% |    80–45 |    75–50 |             43 / 69 / 13 |     3.67e-5 | 19,307 |
| Pro    |   159–91 |    63.6% |    81–44 |    78–47 |             50 / 59 / 16 |     1.66e-5 | 20,835 |

The runner took one position after two to eight turns from each source game.
In its seeded order, we reserved the first 1,080 starts for development,
the next 320 for live play and the last 125 for fixed-clock play. Development
included analysis of earlier self-play traces and experiments with search
widths, replies and Angel placement. The match sets included 308 and 121
Classic positions, respectively. The results mainly describe Classic play.

Exact one-sided paired sign tests excluded split pairs. We did not adjust
the p-values for multiple tests. Every game ended with a win.
The runner checked the source FEN, suggestion preview and resulting boards
on every move. Separate replay through both builds checked all 210,223
moves in the 2,670 games, including inputs, events, resulting positions
and winners.

### Initial layouts

Starting from the initial board of each of the 12 variants and swapping
colors gave 21–3 in Fast, 18–6 in Normal and 17–7 in Pro with the fixed clock.
Pro lost both games on `OffsetArcManaRows` and `AlternatingManaRows`. One
pair per layout is a coverage check and gives too little evidence to judge
strength on any single variant.

The 25 non-Classic starts in development gave 39–11 in Fast, 30–20 in Normal and
29–21 in Pro under the fixed clock. These exploratory games are excluded
from the main comparison.

### Comparing the modes

For 96 development positions starting at offset 96, adjacent modes of v22
played both colors with the clock fixed at zero. Normal won 130–62 against Fast
and Pro won 145–47 against Normal.
Each mode used its usual work limit.

### Planning and finishing

The search now compares complete turns, checks how the opponent can respond
and considers a follow-up. It favors placing an awake Angel near the center
early, where it can cover a Drainer approaching supermana. This bonus falls
as the leading score rises. All three modes open with the same Angel move
in the fixed-clock corpus. Five additional [recorded positions](../test-data/automove-decisions/v22/README.md)
exercise later choices, including a position in game 24 where all three
modes choose different moves.

The search also looks for scoring sequences at each pool. In game 311 a
Spirit can boost a carrier toward a farther pool. In game 254, moving the
Drainer first opens a route for the Mystic to clear the pool. In game 228
the winning turn scores in two different corners. The
[regression tests](../tests/corpora/automove-decisions.test.ts) play each
line one suggestion at a time.

We replayed the 445 match records to the start of their last turn. Both
builds made one suggestion at a time under the fixed clock until the player
won or handed over the turn. These tests share source games with the
matches above.

| Mode   |  v21 wins |  v22 wins | Only v22 won | Only v21 won |
| ------ | --------: | --------: | -----------: | -----------: |
| Fast   | 423 / 445 | 440 / 445 |           18 |            1 |
| Normal | 425 / 445 | 439 / 445 |           16 |            2 |
| Pro    | 431 / 445 | 440 / 445 |           10 |            1 |

This search is selective and can miss a winning combination.
Of the positions the earlier build finished, Fast missed game 1228,
Normal missed games 1361 and 945 and Pro missed game 1327.

### Move validation

We checked every move generated in 5,326 sampled positions against the rules
engine. The sample included all 12 initial layouts, every nineteenth move
with a rotating offset from the first 800 development records, and the
position before the last move in each game. The packed search and rules engine
agreed on all 170,320 transitions, including 840 wins. This check covers the
moves the search generates. It cannot detect omitted legal moves.

### Timing

| Sample     |   Mode | v21 mean | v22 mean | v21 p95 | v22 p95 |
| ---------- | -----: | -------: | -------: | ------: | ------: |
| Turn start |   Fast |    10.42 |    13.33 |   15.01 |   17.85 |
| Turn start | Normal |    48.84 |    57.17 |   61.78 |   76.06 |
| Turn start |    Pro |   514.55 |   604.03 |  650.45 |  650.75 |
| Midgame    |   Fast |    13.78 |    14.82 |   20.38 |   20.04 |
| Midgame    | Normal |    63.70 |    59.48 |   86.24 |   73.87 |
| Midgame    |    Pro |   591.33 |   590.36 |  650.89 |  651.11 |

Average calls took longer at the start of a turn in all three modes. In the
midgame sample, the means were closer and Normal was faster on average.
The table shows elapsed milliseconds per public call on an Apple M5 Max
running other matches at the same time. Deadlines are cooperative, so a
call can exceed its budget.

The first sample used the first 48 starts in the seeded order. The second
used the next 48 source games after half the recorded inputs, rounded down.
These midgame positions varied in how many mon steps remained. For each
sample and mode we warmed up on six other positions, then alternated which
build went first over four passes for 192 calls per build.

### Reproduce the matches

Use a checkout with the v21 commit `09891432ace38bd759053b72214ad07f3e0b4e52`
in its Git history and the dependencies from `npm ci`. From the repository
root, build the current package and both historical references.

The [reference builder](../scripts/build-automove-references.mjs) extracts
the v21 sources under `target/` and applies the [archived v22 changes](archive/automove-evidence/v22.patch)
to a separate copy. It checks the v22 source hash and both bundle hashes
against the [v22 manifest](../test-data/automove-decisions/v22/manifest.json)
before printing the output directory.

```sh
npm run build
ref=$(node scripts/build-automove-references.mjs)
v21="$ref/v21/mons-rules.js"
v22="$ref/v22/mons-rules.js"
```

To repeat the defense comparison and the paired games, use the same shell.
The defense check always uses the current build for the attacking side.
With `--live`, only the defender's clock advances.

```sh
node scripts/check-automove-defenses.mjs --baseline "$v22"
for mode in fast normal pro; do
  case "$mode" in
    fast) workers=3 ;;
    normal) workers=4 ;;
    pro) workers=8 ;;
  esac
  node scripts/compare-automove.mjs --baseline "$v21" \
    --mode "$mode" --offset 1400 --pairs 125 --workers "$workers" --fixed \
    > "$ref/current-vs-v21-$mode.jsonl"
  node scripts/compare-automove.mjs --baseline "$v22" \
    --mode "$mode" --offset 1016 --pairs 64 --workers "$workers" --fixed \
    > "$ref/current-vs-v22-$mode.jsonl"
  if [ "$mode" = pro ]; then workers=6; fi
  node scripts/compare-automove.mjs --baseline "$v21" \
    --mode "$mode" --offset 1200 --pairs 64 --workers "$workers" \
    > "$ref/current-vs-v21-live-$mode.jsonl"
done
```

To repeat the original v22 matches, select the historical candidate explicitly.
Scheduling and other workloads affect live play.

```sh
for mode in fast normal pro; do
  case "$mode" in
    fast) live=4; fixed=3 ;;
    normal) live=5; fixed=4 ;;
    pro) live=8; fixed=8 ;;
  esac
  node scripts/compare-automove.mjs --baseline "$v21" --candidate "$v22" \
    --mode "$mode" --offset 1080 --pairs 320 --workers "$live" \
    > "$ref/live-$mode.jsonl"
  node scripts/compare-automove.mjs --baseline "$v21" --candidate "$v22" \
    --mode "$mode" --offset 1400 --pairs 125 --workers "$fixed" --fixed \
    > "$ref/fixed-$mode.jsonl"
done
```

## v21 against v20

We compared the [v21 production bundle](../test-data/automove-decisions/v21/manifest.json)
with commit `2586c54a40c6c3e2e279f03f408d207c58b9c59f` using Node.js 26.14.0.
Both builds used the public `Game.suggestMove` API with the same limits.
Fast, Normal and Pro had 50, 150 and 650 ms per call, respectively.

### After review

The follow-up fixes preserve all 39 observations in the
[v21 decision corpus](../test-data/automove-decisions/v21/README.md). The
manifest identifies the original build. The reviewed build has SHA-256
`b064f0dd8d586e8b46dd1d239829292f5e8098f0b79f105ff4aa01c2af342b1c`.

In a legal variation of game 933, Fast found a seven-move win and lost track
of it on the next call. The search now counts each reachable mana once in
its estimate of available points and reserves work for each pass. It also
checks whether the last mon step leaves a legal mana move before giving
credit for an attack or Spirit approach. All three modes finish the game
933 variation.

We tested the first 64 positions of the original live comparison against
`2586c54a40`, swapping colors. Independent replay through both builds
verified all 31,910 moves across 384 games.

| Mode   | Won–lost | Win rate | Pairs won / split / lost | v20 mean (ms) | Reviewed mean (ms) |
| ------ | -------: | -------: | -----------------------: | ------------: | -----------------: |
| Fast   |    89–39 |    69.5% |              27 / 35 / 2 |         13.21 |              13.92 |
| Normal |    76–52 |    59.4% |              19 / 38 / 7 |         50.28 |              51.97 |
| Pro    |    85–43 |    66.4% |              25 / 35 / 4 |        527.82 |             550.66 |

The timing columns use the same 48-position procedure described below.

### Original v21 results

All three modes won more games than v20 with each color. They give more
weight to Drainer attacks that fit the attacker's remaining movement, search
Spirit approaches to scoring pushes earlier and check whether a sequence
can win before the turn changes.

#### Live deadlines

| Mode   | Won–lost | Win rate | Pairs won / split / lost | One-sided p |  Plies |
| ------ | -------: | -------: | -----------------------: | ----------: | -----: |
| Fast   |  423–217 |    66.1% |           126 / 171 / 23 |    1.06e-18 | 50,689 |
| Normal |  374–266 |    58.4% |            93 / 188 / 39 |     1.46e-6 | 53,950 |
| Pro    |  363–277 |    56.7% |            85 / 193 / 42 |     8.50e-5 | 52,829 |

The comparison used 320 positions from different complete games, each after
two to eight turns. Both engines played both colors from every position.
There were 308 Classic positions, so the results mainly describe Classic play.

#### Fixed clock

| Mode   | Won–lost | Win rate | Pairs won / split / lost | One-sided p |  Plies |
| ------ | -------: | -------: | -----------------------: | ----------: | -----: |
| Fast   |   163–87 |    65.2% |             48 / 67 / 10 |     2.26e-7 | 19,378 |
| Normal |   152–98 |    60.8% |              35 / 82 / 8 |     2.10e-5 | 20,798 |
| Pro    |  145–105 |    58.0% |             32 / 81 / 12 |     0.00183 | 20,667 |

A separate set of 125 positions, including 121 Classic positions, used
`performance.now()` fixed at zero. This lets each mode search up to its work
limit of 39,936, 184,000 or 2,000,000 units. In the runner's seeded order,
development used the first 1,080 positions, the live matches used the next
320 and the fixed-clock matches used the last 125.

A pair win means the candidate won both colors. A split counts as one game win
per engine. The p-values are exact one-sided paired sign tests excluding
splits, without adjustment for multiple tests. The runner checked source
purity, previews and matching board states on every move. A second replay
checked the recorded inputs, events and winners against both bundles.
All 2,670 games ended with a legal win after 218,311 moves in total.

One fixed-clock pair from each of the 12 initial layouts gave 19–5 in Fast,
18–6 in Normal and 18–6 in Pro.
Fast lost both games on `SwappedManaRows` and Pro lost both on
`SplitFlankManaRows`. One pair per layout is a coverage check. It gives too
little information to estimate strength on any one variant.

#### Finishing the turn

A bounded search now checks longer scoring sequences before ordinary search
can prune them. It prioritizes short routes, then tries setups such as
clearing a pool or spending a potion on a second Spirit push. In the
[recorded positions](../tests/corpora/automove-decisions.test.ts), all three
modes win on the current turn in games 248, 560, 772 and 1238. They also
score two points in game 265.

We also replayed the first 128 source games in the live set up to the start of
their last turn. From each winning position, each engine suggested one move
at a time under live deadlines until it won or handed over the turn. These
records overlap with the live comparison.

| Mode   | v20 wins this turn | v21 wins this turn |
| ------ | -----------------: | -----------------: |
| Fast   |          112 / 128 |          122 / 128 |
| Normal |          119 / 128 |          123 / 128 |
| Pro    |          122 / 128 |          123 / 128 |

In game 1361, Pro used its 512-unit allowance without finding the winning
combination. This was the only endgame in this sample where the previous
build won and the candidate handed over the turn.

#### Timing

| Mode   | v20 mean | v21 mean | v20 p95 | v21 p95 |
| ------ | -------: | -------: | ------: | ------: |
| Fast   |    12.26 |    12.60 |   16.94 |   16.52 |
| Normal |    55.72 |    57.39 |   71.24 |   71.90 |
| Pro    |   641.58 |   642.87 |  666.95 |  655.86 |

We alternated which bundle went first on 48 development positions, with four
passes per mode and 192 timed public calls per build. These elapsed times in
milliseconds include concurrent workloads on an Apple M5 Max. The deadlines
are cooperative, so a call can take longer than its budget.

## Run the reviewed comparison

From the repository root with dependencies installed, use separate files
under `target/` for the two builds and the move traces. The script reports
both bundle hashes. Live results depend on hardware and concurrent work.
The larger original comparison used 320 pairs at offset 1,080 under live
deadlines and 125 pairs at offset 1,400 with `--fixed`.

```sh
mkdir -p target/automove-v20
git archive 2586c54a40c6c3e2e279f03f408d207c58b9c59f src | tar -x -C target/automove-v20
node_modules/.bin/esbuild target/automove-v20/src/entrypoints/mons-rules.ts \
  --bundle --format=esm --platform=browser --target=es2022 --minify \
  --keep-names --legal-comments=none --outfile=target/automove-v20/base.mjs
npm run build
for mode in fast normal pro; do
  workers=4
  if [ "$mode" = pro ]; then workers=10; fi
  node scripts/compare-automove.mjs --baseline target/automove-v20/base.mjs \
    --mode "$mode" --offset 1080 --pairs 64 --workers "$workers" \
    > "target/live-$mode.jsonl"
done
```

To save a current build as a baseline, copy `dist/mons-rules.js` and
`dist/rules-core.js` into the same directory under `target/` before rebuilding.
Pass the copied `mons-rules.js` to `--baseline`. For each split build, the
runner embeds the shared module as a data URL in the entry's import and
reports the SHA-256 of the resulting bytes sent to every worker. Older
standalone bundles keep their original bytes and hashes.

## v20 against v19

The baseline is commit `da9fbc0cfdf1da45fa109fa753dfa8cd75a8e25c`. Both builds
used Node.js 26.14.0 and the repository's production bundling options. The
comparison used the public `Game.suggestMove` API, including the normal
50, 150 and 650 ms deadlines and unchanged node limits.

### After the movement fixes

The evaluator checks how far one Spirit can walk between pushes and whether
the last step would end the turn. In the [recorded game tests](../tests/corpora/automove-decisions.test.ts),
Fast wins game 248 on the current turn and scores two points in game 265.
The fixes preserved all 39 original v20 fixed-clock decisions.

The runner snapshots both bundles before play and reports the hashes of
those bytes. Each mode played both colors from 128 positions under live
deadlines, including 124 Classic positions. Independent replay through both
builds verified all 59,428 moves and every result.

| Mode   | Games won–lost | Win rate |  Plies |
| ------ | -------------: | -------: | -----: |
| Fast   |         175–81 |    68.4% | 18,398 |
| Normal |         182–74 |    71.1% | 20,442 |
| Pro    |         171–85 |    66.8% | 20,588 |

A warm timing comparison against the build immediately before the movement
fixes alternated the order on 48 development positions over four passes.
Mean elapsed time under concurrent load rose from 11.74 to 12.03 ms in
Fast, 55.00 to 55.60 ms in Normal and 645.37 to 647.46 ms in Pro.

### Original v20 results

The results through the timing section below describe the build and runner
identified in the [v20 manifest](../test-data/automove-decisions/v20/manifest.json).

| Mode   | Games won–lost | Win rate | Pairs won / split / lost | One-sided p |  Plies |
| ------ | -------------: | -------: | -----------------------: | ----------: | -----: |
| Fast   |        405–235 |    63.3% |           118 / 169 / 33 |    1.02e-12 | 47,871 |
| Normal |        375–265 |    58.6% |            96 / 183 / 41 |  0.00000148 | 51,953 |
| Pro    |        385–255 |    60.2% |           100 / 185 / 35 |     9.70e-9 | 52,889 |

Both engines played each side of the same 320 positions. Each position
came from a separate complete game after two to eight turns. Development
used the first 310 positions in the seeded order. The comparison used the
next 320. Of those, 312 were Classic, so these results primarily describe
Classic play. A pair win means the candidate won with both colors. A split
counts as one game win for each engine. Each p-value comes from an exact
one-sided paired sign test excluding splits, without a multiple-test correction.

A second comparison fixed the search clock at zero, so both builds could
use their full work ceilings. These pairs used the next 128 positions in the
same order, separate from development and the live comparison.

| Mode   | Games won–lost | Win rate | Pairs won / split / lost | One-sided p |  Plies |
| ------ | -------------: | -------: | -----------------------: | ----------: | -----: |
| Fast   |         163–93 |    63.7% |             48 / 67 / 13 |  0.00000383 | 18,846 |
| Normal |        143–113 |    55.9% |             36 / 71 / 21 |      0.0314 | 20,514 |
| Pro    |         163–93 |    63.7% |             47 / 69 / 12 |  0.00000256 | 21,269 |

The runner checked the suggestion, preview, source FEN and resulting board
on every ply. Independent replay of the saved inputs through both builds
also checked the events and winner. All 2,688 games ended with a legal win.

A separate fixed-clock check started from each of the 12 initial layouts and
swapped colors. The results were 14–10 for Fast, 15–9 for Normal and 14–10
for Pro. Every mode lost both games on at least one layout. One pair per
variant gives a coverage check with too little data to infer strength on
an individual layout.

### Spirit defense

A [regression test](../tests/automove/suggestion.test.ts) demonstrates a
position at 3–4. Moving the mana on (9, 8) next to the pool gives Black
enough steps to bring the Spirit into range and score. All three modes
move a different mana instead.

A tactical screen took the first qualifying position per game in the
development set. The search had only regular mana moves, no immediate
scoring move, and at least one choice that allowed a two-point Spirit
reply and one that avoided it. We counted a reply when the Spirit could
walk through empty squares and push the moved mana into a pool. Each
counted reply was replayed through the rules engine.

| Mode   | Baseline allowing the reply | v20 allowing the reply |
| ------ | --------------------------: | ---------------------: |
| Fast   |                   104 / 186 |                1 / 186 |
| Normal |                    97 / 186 |                0 / 186 |
| Pro    |                    84 / 186 |                1 / 186 |

These fixed-clock counts measure a specific tactical risk. Accepting a
capture can sometimes be a reasonable trade. The held-out games above
measure the overall effect on play.

### Timing

A separate warm timing check alternated which engine went first on each
position. It repeated 48 development positions four times per mode for 192
public calls per build. The table shows elapsed milliseconds on an Apple M5
Max running other workloads at the same time.

| Mode   | Baseline mean | v20 mean | Baseline p95 | v20 p95 |
| ------ | ------------: | -------: | -----------: | ------: |
| Fast   |          8.72 |     8.72 |        11.06 |   10.83 |
| Normal |         38.03 |    38.39 |        45.96 |   46.28 |
| Pro    |        596.97 |   611.05 |       678.15 |  701.37 |

Normal and Pro took slightly longer on average in this sample. Scheduling
and machine load varied during the run. The deadlines are cooperative, so
elapsed time can exceed the nominal budget.
