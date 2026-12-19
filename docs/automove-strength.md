# Automove strength

The baseline is commit `da9fbc0cfdf1da45fa109fa753dfa8cd75a8e25c`. Both builds
used Node.js 26.14.0 and the repository's production bundling options. The
comparison used the public `Game.suggestMove` API, including the normal
50, 150 and 650 ms deadlines and unchanged node limits.

## Current results

The evaluator checks how far one Spirit can walk between pushes and whether
the last step would end the turn. In the [recorded game tests](../tests/corpora/automove-decisions.test.ts),
Fast wins game 248 on the current turn and scores two points in game 265.
All 39 v20 fixed-clock decisions are unchanged.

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

## Original v20 results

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

## Spirit defense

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

## Timing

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

## Run the revised comparison

From the repository root with dependencies installed, run the following
commands. The script writes one JSON line per pair, then a summary with both
bundle hashes. Keep the traces under `target/`. Parallel games share CPU
time, so live results vary with scheduling and hardware. Add `--fixed`
to compare at the deterministic work ceilings.

```sh
mkdir -p target/automove-baseline
git archive da9fbc0cfdf1da45fa109fa753dfa8cd75a8e25c src | tar -x -C target/automove-baseline
node_modules/.bin/esbuild target/automove-baseline/src/entrypoints/mons-rules.ts \
  --bundle --format=esm --platform=browser --target=es2022 --minify \
  --keep-names --legal-comments=none --outfile=target/automove-baseline/base.mjs
npm run build
for mode in fast normal pro; do
  workers=5
  if [ "$mode" = pro ]; then workers=10; fi
  node scripts/compare-automove.mjs --baseline target/automove-baseline/base.mjs \
    --mode "$mode" --offset 950 --pairs 128 --workers "$workers" \
    > "target/automove-$mode.jsonl"
done
```
