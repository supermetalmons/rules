# Automove strength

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
