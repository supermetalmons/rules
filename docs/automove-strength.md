# Automove strength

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
