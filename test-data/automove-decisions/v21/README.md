# Automove decisions v21

This version keeps the 13 source positions and preference order from v20.
Each observation used the public `Game.suggestMove` with `performance.now()`
fixed at zero. Every suggestion was previewed and replayed from its source FEN.

The search checks for a win this turn, gives Spirit steps toward scoring pushes
higher priority and weighs Drainer exposure more heavily. A walking attacker
must have enough steps left. The three preferences retain their original
deadlines and work limits.

| Mode   | Changed observations from v20                              |
| ------ | ---------------------------------------------------------- |
| Fast   | `retained-release`                                         |
| Normal | `initial-InnerWedgeManaRows`, `retained-release`           |
| Pro    | `initial-OffsetArcManaRows`, `initial-AlternatingManaRows` |

See the [paired matches](../../../docs/automove-strength.md) for results
from later positions. Keep this payload immutable. Record future changes
in a new version directory.
