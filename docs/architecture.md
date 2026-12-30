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

- `model` owns domain values, copying and equality.
- `board` owns geometry, variant configuration, and storage.
- `rules` owns legality, counters, and event application.
- `codec` translates between canonical serialized and in-memory values.
- `game` owns orchestration, staged input, history, and query caches.

`engine/model/domain.ts` has one type-only geometry dependency for the shared
location shape. The architecture test enforces all other engine direction,
acyclic imports, a flat automove directory and direct-import rules. The
package check counts minified JavaScript including the shared module once
per entry point. The rules-only entry has a budget of 64 KiB and the full
entry has a budget of 144 KiB.

## Rules and previews

The game owns one input resolver with a cache scoped to the current board
and counters. Each validated prefix identifies its next stage. Locations and
modifiers have distinct integer ranks, shared with fallback ordering. The
completion cache includes a leading digit to distinguish prefix lengths. A stage
either rejects the input, requests another choice with any events already
compiled, or completes the move. Only a Demon stepping onto a fixed Bomb
or Potion can explicitly ignore its step and keep the attack. Attack
aftermath, pickups, mana exchanges and scoring have one compiler each.
Missing elements in a typed input array invalidate the entire move, including
when the elements before the gap would otherwise form a complete move.

Empty and single-input previews use the live engine's read-only queries.
Options exclude Spirit targets without a legal landing and pickups or
attacks that the event compiler would reject.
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
History verification still reconstructs the full tracking log. Takeback FENs
and tracking entries form independent, immutable linked lists. Each history
owns its cursors. Copies, verified histories and rewinds share earlier nodes.
Only a snapshot for the caller materializes detached arrays. Restoring a
previous turn checks that the supplied takebacks belong to the same variant,
turn and player and agree with the tracking log in order. A game loaded
from FEN can retain earlier snapshots from that turn without marking its
history verified. The history test undoes and replays every eligible move
and rewinds the recorded games with and without saved snapshots.

## Automove

Automove is one flat packed-search implementation:

| Modules                                               | Responsibility                                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------- |
| `allocation`, `board`, `state`                        | Allocation failures, packed board values, position copying, mutation and hashing |
| `bridge`                                              | Lossless conversion between engine state, packed moves, and public inputs        |
| `moves`, `move-cache`, `ordering`                     | Complete-move generation, per-search move lists and deterministic ordering       |
| `evaluation-weights`, `mana-evaluation`, `evaluation` | Validated weights, reusable mana features, attack data, and position scoring     |
| `search-tuning`, `transposition`, `search`            | Search limits, bounded caches, iterative deepening, and selective PVS/negamax    |
| `pool-routes`, `pool-finishes`                        | Individual pool routes, targets and move priorities                              |
| `setup-evaluation`, `turn-search`                     | Positional setup, complete turns, replies and follow-ups                         |
| `selector`                                            | Public preference profiles, deadlines, and optional searcher reuse               |
| `suggestion`                                          | Source-pure application checks and deterministic legal fallback                  |

The public profiles are fixed:

| Preference | Wall-clock budget | Fixed-clock node ceiling | Threat spare scale | Learned residual |
| ---------- | ----------------: | -----------------------: | -----------------: | ---------------- |
| Fast       |             50 ms |                   39,936 |                25% | None             |
| Normal     |            150 ms |                  184,000 |                35% | None             |
| Pro        |            650 ms |                2,000,000 |                25% | Frozen mon PST   |

Each profile explicitly selects a planner tier, evaluation model, futility
bound policy and whether to retain a verified challenger on interruption.
The node limit controls available work and table allocation. Changing the
limit leaves the planner tier intact. Evaluation caches distinguish the
model as well as the weights, threat tuning and static layout.

All stages share one work counter and a cooperative deadline. Runtime, JIT,
cache and garbage-collection timing can change a live selection. If no supported
move is available, allocation fails or the selected move cannot be applied,
`suggestion` returns the first deterministic complete legal move. Suggestions
must leave the source game byte-for-byte unchanged.

The packed generator may skip early mana moves. Fallback walks the engine's
complete choices on a private fork, in row-major order with Potion before
Bomb. A spare potion action after the mon steps allows both kinds of start
together. Otherwise it exhausts mon starts before trying remaining legal
mana moves. A blocked Spirit target cannot hide the only legal move.
An empty preview also offers mana if no suggested mon start can complete.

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
same continuation on the next call. The direct search counts a second
delivery when the Drainer can deliver its load, collect another mana and
return to the same pool within the remaining steps.

Pool analysis first looks for a Drainer route or a mana source within
the maximum push distance plus a regular step. It counts loose mana and
the opposing Drainer's load. Target selection chooses the delivery,
potential attack or Spirit assist. When a regular mana step requires a
second pool it can return to the general finish search. Ranking then
filters and scores the moves in generation order. The pool-specific and
unranked callers skip ordinary Spirit approach and advance bonuses, since
only the tactical search and general finish search read those keys.

Each pool gets an initial pass of up to 768 units. A move usually
gets a quarter of the remaining work. A later Spirit step tied for
first place gets a third. The first move gets half with two or more
potions, or with one potion for a Spirit step at or above the tactical
priority threshold. The single-potion extension does not apply to an
opponent's reply when one point would win.

At the root, after a mon has moved and with a potion available, the
leading move gets three quarters if it advances a two-point load or
is a high-priority Spirit step. If the Drainer holds friendly mana
and two points are needed, the leading Spirit step still gets half.
This keeps alternatives open for a boost followed by a mana exchange.
Each allowance has a minimum of 16 units when available. The last
candidate can use the rest.

If no pool yields a win, the search can revisit one pool where a first
move reached its individual allowance. It chooses the one that used the
least work and starts a fresh set of visited positions. The retry divides
work between the second moves instead, giving a promising first move
more time to explore different continuations. On the current turn it can
use the remaining work from all four passes, up to 3,072 units in total
including the first passes.
When checking an opponent's reply, the search usually retries with
whatever remains of that pool's 768 units. If the opponent needs three
points or fewer, a two-point delivery and a regular mana step could win.
In that case the retry can use up to 768 units from the remaining work
across all four pools. When the defender has spent all mon steps and
the regular action, an opponent with potions can have many possible
replies. In this situation Fast limits the extended retry to 128
units per opponent potion, capped at 768. It can always use whatever
remains of that pool's initial allowance. Normal and Pro retain the
full retry allowance. All four pools and
the retry together still have at most 3,072 units. The follow-up
search has no retry. The global work limit and deadline apply throughout.

Each pass estimates the points in reach across all pools and counts
each mana once. A Drainer delivery at one pool can combine with a Spirit
assist at another. The search allows for the return trip from a pool
when multiple deliveries are needed. It normally ranks Drainer routes
by steps per point needed. Ties favor more points,
then usually a pickup near the midpoint between the Drainer and pool,
then a shorter walk to the pickup. When three or more points are needed,
it reserves friendly mana that can score with a single regular step.

With two points left to win and two available Spirit pushes, the search
favors a reachable two-point pickup for a Drainer that is empty or
carrying only one point. The Spirit can pass that mana twice to the
Drainer or boost the Drainer to the exchange and back. When this delivery
requires help, the search saves the pushes for that route. It keeps a
two-point push available when a regular step can supply a third point.
If the Drainer holds a one-point mana, the setup search can split
the pushes between the carrier and a second mana. The regular step
can then complete the second score. When a two-point pickup needs help
and the Spirit is already in range, the Drainer can approach first and
save the pushes for the loaded part of the journey. The search also
favors approaching a winning pickup two squares away when the pool
is beyond walking range and the Spirit can help with multiple pushes.
If the Spirit is already in range to boost the Drainer, the search keeps
that boost available before the walk.
With a one-point load the Spirit can assist a second one-point mana
if the combined walk fits.
If that mana can score with the regular step, the carrier can walk
straight to the pool without waiting for the Spirit.

When that second mana is two squares from the pool and is also the
Drainer's target, leaving the Spirit base first can make the assist possible.
If the two walks cannot both fit, the Spirit can approach first and
boost the loaded Drainer. With three points left to score and one
regular step ready, the search favors a Spirit square in range of both
a two-point pickup and the empty Drainer. That position allows two
successive passes. A Spirit can also push the opposing carrier onto
another friendly mana, then push the dropped point toward a pool.
If the opposing carrier holds a two-point load next to an empty,
awake Drainer, the Spirit can force an exchange with loose mana. A
second push passes the dropped load to the Drainer. The search favors
this when the Drainer can reach the pool and two points suffice or a
regular step can add the third point. The Spirit can also force an
opposing carrier to swap supermana for adjacent mana. That leaves
the supermana available for a walking pickup. When the friendly Drainer
holds one point and three are needed, the search also considers an
exchange followed by a second push toward the Drainer. The Drainer can
trade up to two points and the regular mana step can supply the third.

The search favors trading a two-point load for friendly mana to set up
two separate points only when another loose mana has a legal scoring
step. Mana beside a blocked pool and the pickup itself cannot supply
that step. An empty Drainer on a pool can still accept mana.

A Drainer beside a pool can exchange friendly mana, deliver the replacement,
then score the dropped mana with a regular move. To set up this exchange
with two pickups, it favors collecting the mana farther from the midpoint
first. The Spirit can boost the carrier or bring the replacement closer.
It can also push loose mana off the carrier's shortest path. When a push
can win immediately, a nearby ally can move aside to let the Spirit approach.
Moving a carrier into range earns a boost bonus only if the Spirit is
already off its base. When a Spirit route can supply the two points
needed, the bonus still applies to a one-point load. For a two-point
load, the Spirit route takes priority. With four or more points needed,
the search favors walking a load into the pool to save pushes for the
next score. It prioritizes a Spirit approach when another regular mana
step is ready and multiple pushes or a short delivery can help.
With two pushes available, the Spirit can bring a replacement from four
squares away while the Drainer waits beside the pool. For a series of
three or more pushes that needs the full reach of the Spirit, the search
favors an approach that keeps the last push in range as well as the first.

When the opposing Drainer carries two points, the search first checks
whether the Spirit can push it to the pool with the available actions
and steps. If so, it favors the push over attacking to release the mana.
An Angel guarding the carrier also makes the search keep a route already
worth enough to win. A Drainer already carrying two points keeps its
delivery route when it can win directly or a nearby mana can supply
the third point with a regular step. If the Drainer needs to score
alongside a Spirit push and approaching the carrier would cost too many
steps, the Spirit can help a loose mana reach the pool.

An opposing Drainer on a pool can block a delivery while still accepting
loose mana. When the carrier holds friendly mana within two squares of
such a pool and still has its regular step, the search prioritizes an
exchange. The dropped mana can move straight in from an adjacent square
or get a Spirit assist from two squares away.

For a relay, the Drainer aims for a square exactly two squares from
the Spirit. The search still favors a pass when it brings a pickup
within walking distance, and favors an exchange only if the remaining
steps and pushes can cover the trip. If a regular step can score one
point, two Spirit pushes can deliver another friendly mana from two
squares away. With a spare push the Spirit can set up the approach to a
blocked pool while keeping an action to clear it.

Trading one two-point mana for another on the chosen route keeps its
priority. After scoring, the search usually considers all pools together.
It keeps looking at the same pool if the opposing Drainer beside it still
holds friendly mana that an attack or Spirit exchange could release, or
if the Drainer scores there and the Spirit can still push twice toward
the same pool. After scoring at another pool, the search keeps its
original target if the opposing carrier is two or more squares away
from it and the remaining Spirit pushes can cover that distance.
When a second friendly mana is two squares away, walking the first point
home can save both actions for that second delivery.
With a two-point load, four steps and a separate regular move, the
Drainer can also swap twice. The first exchange leaves the two-point mana
beside the pool. The Drainer carries friendly mana next to the pool, swaps
back and delivers, leaving the regular move to score the last point.
An awake opponent on the pool cancels this double-swap bonus so an
attack can clear the pool first.
When both a delivery and a push are needed at the same pool, sending
the opposing Drainer in first can block the delivery. The search
favors bringing the loaded Drainer closer if both walks fit. It can
do the same while waiting for an ally to vacate the pool.

The search checks for a clear shortest path when ranking carrier steps
toward a pool or a replacement pickup. This includes the outward trip
when the Drainer starts on a pool. To score one point, a waiting Drainer
can have the Spirit bring a pickup closer before attacking a blocker.
When every step is needed for a direct delivery to an empty pool,
the carrier can keep its load instead of seeking another pickup.
If one point wins and the shortest walk is blocked, the carrier can
step sideways into Spirit range. The search favors this move when a
push can make up the step and the new route is clear.

The search considers moving an ally off a one-step detour only if
both the extra step and the move to clear the way fit.
It can also use a spare step to line up an attack on a blocker. A Demon
can attack to clear its own square or move into position while the
Drainer still has to leave its attack lane. The search can also clear the
Mystic's firing square or open a short detour around the blocked route.
When an opponent blocks the pool, picking up the winning mana can
free an attack square at the same time.
Before redirecting a Drainer to pick up mana on the firing square, it
checks for a walk around any obstacles and budgets both mons' walks
and the delivery. A swap on the diagonal can
block the shortest path back to the pool. If a single point wins, the
Drainer can leave friendly mana at the entrance for the regular step
and move aside for the Mystic. When the Spirit can reach the occupied
pool, the Drainer can clear the same diagonal for a push.
When the Drainer already carries enough points to win, the search looks for a
blocker on its route before targeting another carrier. A Spirit can push
a guarded occupant directly. Pushing the guard only gets the same priority
when the Spirit has a second push available. If an ally cannot leave the
pool, the search can make room by moving another ally or pushing an enemy
away before the final mana step.

Among equally valuable Spirit targets the search favors one already in
range, but a blocked pool or a nearby opposing carrier can make a shorter
push preferable. The Drainer and Spirit share a movement budget.
When the Spirit has just enough movement to reach the target and no
Drainer route remains, the search can skip Spirit steps that leave the
target out of range. It keeps those steps when multiple two-point
targets are in reach, or when one point wins and there are several
targets of either value. When a potion pickup is needed, the
Spirit can make an assist before leaving its current square.
If walking to the pickup and pool would leave too few steps for
the Spirit to reach a separate push, the search can try the Spirit first.
When the two mons aim at the same one-point pickup and both walks fit,
the Spirit can approach first to open a second scoring route.
It can also move mana out of the carrier's way if there are enough
actions left to boost the carrier home. When checking for a spare action
to clear a path, the search counts only potions already collected.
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
playing the pickup grants the extra action. A Spirit with its action
available can collect and throw a bomb to clear the pool, then push mana
into it. Throwing an existing bomb at another target can also free the
Spirit to act. The search charges every simulated move to the shared
budget, stops at a turn change and requires a win by the original player.

When two points would win, loose friendly mana beside another pool can
supply the final point. The search can spend a spare mon step to move an
ally off that pool. If an opposing carrier can drop the other point within
walking distance, the search prefers that route over one that needs a
boost. The Spirit can then spend its action on the exchange.
When one point wins, mana is two steps from a pool and the Spirit has
a single push, the search checks the landing squares for an assist.
If they are blocked and the Drainer can make the trip, the search
favors the delivery. If the Drainer has time to leave a nearby pool,
it can walk out to receive a Spirit pass and bring the mana back. Longer
combinations can open a blocked square with an earlier score.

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

The planner evaluates setup while the combined score is below three.
After that, it uses setup only if the player still has the regular action
and both players have fewer than four points. This decision applies to the
whole search for one suggestion. There are two exceptions. With four
or more steps left and both Drainers recovering, the search prioritizes
tactics. It does the same when both players are within two points of
winning, the opposing Drainer is within two steps of a pool, and
the active Drainer is recovering or the active side can spend a potion
against a loaded opposing Drainer.

After the opening turn, when both Drainers are present, setup searches
spread the work across more plans and sample fewer replies per plan.
Every plan still faces the separate search for a winning reply.

| Setup mode | Own beam | Initial plans | Reply beam | Replies per turn | Follow-up beam |
| ---------- | -------: | ------------: | ---------: | ---------------: | -------------: |
| Fast       |       32 |            32 |          6 |                1 |              5 |
| Normal     |       72 |            50 |         18 |                1 |             10 |
| Pro        |      198 |            98 |         58 |                2 |             27 |

In ordinary play, the planner rewards an awake Angel near the center.
The bonus per square falls from 1,900 at 0–0 to 300 when either player
reaches four points. In setup searches with both Drainers present, the
planner changes how it evaluates a handoff. It keeps 44% of the tactical
evaluation and 20% of the Angel bonus. It then compares the two sides'
scores, carried mana, development and shortest trips for one and two
points. The trip estimate adds the distance to a pickup and the distance
from there to a pool, up to 12 squares. Loose friendly mana gains value
near home and near a pool. An opponent blocking the pool reduces that
value within two squares. For an unfinished turn, Fast gives this
evaluation 45% of the weight and Pro gives it 35%. Normal uses it at
handoff only.

The setup evaluator scans loose mana once for both colors. Two tables
hold the signed development and mana progress values by square. The
evaluator checks pool access and Drainer cooldowns on the current board
before returning the lead from the active player's perspective.

The setup search also compares supplies. The bonuses depend on whether
the planner is still building the turn or evaluating the handoff.

| Advantage                         | During turn | At handoff |
| --------------------------------- | ----------: | ---------: |
| Each potion                       |       8,300 |      7,800 |
| Each held bomb                    |       4,100 |      5,250 |
| Each step closer to a free pickup |       1,300 |        900 |

For each unclaimed pickup the search compares the nearest awake mon of
each color. Distances beyond five steps count as six. This estimate
ignores obstacles and follows pickups that the Spirit moves. When one
Drainer is absent, the planner retains the during-turn values at handoff.

While a turn is still in progress, the planner gives 2,000 for retaining
the regular action and rewards the best available attack on an Angel,
Spirit or Drainer. It checks for an open attack square within the remaining
movement and gives the greatest weight to a carrier. With enough actions,
it also considers an attack against a guarding Angel followed by a strike
on the carrier. It keeps a direct bomb attack available in that comparison.
The estimate can miss obstacles along the route or underestimate the cost
of lining up both attacks. At handoff only the resulting position counts.
The tactical search and the passes that look for immediate wins use their
original evaluation.

During setup, the search groups unfinished plans in bands of 45 evaluation
units after the first move. It skips this grouping when the Drainer already
carries mana and its side has at least two points. In that situation, moves
with similar scores can enable different combinations of deliveries. The
search groups completed multi-move plans in bands of 240 units. With
the setup widths in the second table, it also groups unfinished replies
and follow-ups in bands of 45. Other completed turns use bands of 160
units in Fast and Normal or 52 in Pro.

The planner keeps extra completed turns up to the width of its own beam.
When only one move remains, it keeps every generated choice. A second
list saves alternatives that lost a score comparison within a band but
started with a different move. It keeps at most one per first move and
band, with the same size limit as the main list. During setup, the planner
orders both lists together. For each earlier plan that starts with the
same move, a plan loses 1,800 units of ordering priority. This changes
which plans get checked first and leaves their evaluation unchanged.
Outside setup the main list comes first. If every initial plan loses,
the planner keeps checking until a plan survives, both lists run out or
the search hits its budget.

Before searching a reply or follow-up, the planner checks for a win in that
turn with up to 96 units each for direct routes and setups. Each initial
pool pass gets up to 768 units for the opponent's reply and 96 for the
follow-up. When a pool check finds a winning
reply, subsequent replies try that pool first. When another plan reaches
handoff after multiple inputs, the search first tries the most recent
winning reply on a copy of that position. Each input costs one work unit
and must still be legal. Only an actual win before the turn changes can
rule out a plan this way. If the line breaks, the regular reply search
runs. Both the saved line and pool preference reset on each suggestion. For
each remaining plan the search takes the worst sampled reply. It weights
the positions after the original turn, the reply and the best follow-up
at 18%, 42% and 40%, respectively, from the original player's perspective.
A later win depends on which replies were sampled. The planner caps
the follow-up at 50,000 during setup and 85,000 otherwise.

If every retained plan loses, the planner tries two defensive searches.
With the regular action available, it checks threats first. With that
action spent, it checks movement first.

The movement search can combine a walk, an action and a final mana move.
It favors pickups and squares beside loose mana. With at least two mon
steps left, it also favors interrupting moves on the last winning reply. Fast uses this hint when the regular action
remains. When the opponent needs two points and has no potions, Fast
can give up this ordering bonus to explore other Spirit defenses. It
does so when the tactical choice would boost a loaded Drainer or move
the Spirit while an empty opposing Drainer is beside a pool. Normal
and Pro use the bonus even after spending the regular action.
Swapping identical mana earns a pickup bonus only if the swap leaves the
loose mana farther from a pool. The planner checks moves of the mana
nearest a pool first, preserving generation order at equal distances.
With multiple steps it also favors blocking a pool, its entrance or an
opposing Drainer or Spirit. If the opposing Drainer is on a pool, the search looks for a
block on the square where a push could bring mana within two steps.

With the regular action spent and no mon steps left, the planner has
already checked the immediate handoffs. Otherwise the movement search
uses the following limits after the first step.

- Fast checks one to three remaining steps after spending the action.
  This movement pass concentrates on mon steps and the regular mana
  step. The threat search still considers potion actions.
  With the action available, it checks the last step or action, and
  longer combinations when the Drainer is away from the pool and a mon
  has moved. If both Drainers are recovering, it can check a full walk
  from the start of the turn to intercept the opponent's next delivery.
  The width is 256 with at most two steps left. For longer
  combinations it is normally 96 with the action and the usual beam
  width without it. With four steps and the regular action available,
  Fast can narrow the width to eight to leave time for a tactical defense.
  This requires an awake Spirit and an awake Drainer without mana. It
  applies when the Spirit is within four squares of a guarded carrier
  three or four steps from a pool, or within three squares of a recovering
  enemy Drainer. If the Spirit is already at push distance, a supermana
  carrier keeps the wider search. At other distances, Fast also keeps
  the wider search when its own Drainer can reach the opposing carrier
  with at least one step to spare.
- Normal keeps up to 512 positions.
- Pro keeps up to 768 positions when the action is spent or at least
  four steps remain. With fewer steps and an available action, it checks
  up to 256 positions while preserving time for tactical search.

The threat search usually keeps four positions. Fast keeps eight
when the regular action is available and a loaded opposing Drainer is
next to a pool. It looks for attacks on the opposing Spirit and Drainer, including attacks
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
piece-square residual through the `learned-pro` model setting. Fast and Pro
share the same base weights. The base model never loads the learned table.
Transposition scores use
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
[automove decisions v24](../test-data/automove-decisions/v24/README.md). It covers
18 states across all three preferences, or 54 decisions, with
`performance.now()` fixed at zero. The tests also replay all 36 Fast and
Normal decisions with fresh searchers so each uses its compact table.
The READMEs and manifests beside every
protected automove corpus contain the historical provenance. Keep that
history in its original directory.

See the [paired comparison](automove-strength.md) for v24 results and instructions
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

The packed-transition test applies every generated move at each recorded
position both to the packed board and to an independent rules-engine fork.
It compares the resulting cells, scores, counters, winner, derived indices
and incremental hash. Move generation is selective, so separate fallback
tests cover legal inputs outside that selection. At the same positions,
the input-prefix test follows every choice offered by preview through
to a complete move. It also checks the legal mana moves outside the
suggested starting locations.

After building, run
`node scripts/check-automove-performance.mjs --baseline path/to/mons-rules.js`
on an idle machine. Keep the reference entry beside its own `rules-core.js`.
The check alternates builds on the same 96 recorded starts after 12 warmups
per mode and fails if mean suggestion time increases by more than 5% in any
mode. The default fixed clock measures full work, including searches that
would hit a live deadline. Add `--exact` to require the same move, events
and final FEN, or `--live` to check caller latency under real deadlines.
The JSON Lines report lists changed moves by start index. Keep this
comparison outside parallel CI jobs to reduce timing noise.

To reproduce a comparison with 0.4.15, run these commands in a clone
that has the historical release commits.

```sh
npm run build
ref=$(node scripts/build-automove-references.mjs)
node scripts/check-automove-performance.mjs --baseline "$ref/0.4.15/mons-rules.js" --exact
node scripts/check-automove-performance.mjs --baseline "$ref/0.4.15/mons-rules.js" --live
```

Release preparation uses `npm run bump`, followed by
`npm run publish -- --check-only`; `npm run publish` performs the validated
publish from a clean worktree.

All existing payloads under `test-data/complete-games/v1/`,
`test-data/automove-decisions/`, and `test-data/compatibility-edge-cases/v1/`,
plus `test-data/rules-regressions.jsonl.gz`, are immutable. Never normalize,
deduplicate, reorder, regenerate, or replace them. Put a changed source corpus
in a new version directory and put derived reports under `target/` or the OS
temporary directory.
