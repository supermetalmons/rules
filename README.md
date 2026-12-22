# Mons rules engine

Dependency-free TypeScript rules for Super Metal Mons. The ESM-only package
runs in browsers, Web Workers, Node.js, and Firebase Cloud Functions.

## Install

```sh
npm install mons-rules
```

## Use

```ts
import { Game, GameVariant, type Input } from "mons-rules";

const game = new Game({ variant: GameVariant.Classic });
const inputs: Input[] = [
  { kind: "position", position: { row: 10, column: 5 } },
  { kind: "position", position: { row: 9, column: 4 } },
];

const preview = game.preview(inputs);
if (preview.kind === "complete") {
  game.play(inputs);
}

const suggestion = game.suggestMove("pro");
if (suggestion !== undefined) {
  game.play(suggestion.inputs);
}

const restored = Game.fromFen(game.toFen());
```

`preview` resolves typed inputs without mutation. `play` and `playFen` apply
only complete legal moves. `toFen` serializes canonical game state and
`Game.fromFen` restores it.

For clients that only play, validate, or replay moves, use the smaller
rules-only entry point. It omits `Game.suggestMove` and the automove search
engine.

```ts
import { Game, resolveMatch } from "mons-rules/rules";
```

Both entry points share the same rules engine. In TypeScript, use
`import type { RulesGame } from "mons-rules"` for functions that accept
either game class. If you copy built files directly, keep `rules-core.js`
beside the entry file.

Automove looks for a win this turn, then compares plans against possible
replies and follow-ups. Fast, Normal, and Pro have cooperative deadlines of
50, 150, and 650 ms per suggestion. A call can run past its deadline and
the selected move can vary with timing. Suggestions are complete, legal,
and leave the source game unchanged. See the
[playing-strength comparisons](https://github.com/supermetalmons/rules/blob/main/docs/automove-strength.md)
for results and timing measurements.

Published JavaScript targets ES2022 and automove uses the Web-standard
`performance.now()` clock. Node.js 22.13 through 22.x, or Node.js 24 or newer,
is required for Node consumers and repository tooling.

## Validate

```sh
npm run check
```

Maintainer boundaries and immutable-data rules are in
[docs/architecture.md on GitHub](https://github.com/supermetalmons/rules/blob/main/docs/architecture.md).

## Release

```sh
npm run bump
npm run publish -- --check-only
npm run publish
```
