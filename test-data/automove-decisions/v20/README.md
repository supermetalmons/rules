# Automove decisions v20

This corpus keeps the 13 source states and preference order from v19. The
public `Game.suggestMove` observations use a fixed `performance.now()` of
zero. Every selected move was previewed and replayed from its source FEN.

A Spirit can score two points by pushing opposing mana into a pool. The
evaluator also values a push that sets up a regular mana step. A Drainer
retains the two-point trip premium while its side is active or an awake
Angel guards it. All modes keep their previous time budgets and work limits.

| Mode   | Changed observations from v19 |
| ------ | ----------------------------- |
| Fast   | None                          |
| Normal | `initial-BentCenterManaRows`   |
| Pro    | `retained-release`             |

Most fixtures are initial positions. See the [paired matches](../../../docs/automove-strength.md)
for results from later positions. Keep this payload immutable and use a new
version directory for future changes.
