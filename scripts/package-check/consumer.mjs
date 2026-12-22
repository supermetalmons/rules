import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runInNewContext } from "node:vm";

import { build } from "esbuild";

import { expectedRuntimeExports, packageName } from "./config.mjs";
import { run } from "./support.mjs";

export async function assertPackageConsumer({
  expectedFiles,
  manifest,
  packageRoot,
  toolingRoot,
}) {
  const temporaryRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "mons-rules-package-check-"),
  );

  try {
    const packDirectory = path.join(temporaryRoot, "pack");
    fs.mkdirSync(packDirectory);
    const reports = JSON.parse(
      run("npm", ["pack", "--json", "--pack-destination", packDirectory], {
        cwd: packageRoot,
      }),
    );
    assert.equal(reports.length, 1, "npm pack must produce exactly one archive");

    const report = reports[0];
    assert.equal(report.name, packageName, "packed package name changed");
    assert.equal(report.version, manifest.version, "packed version changed");
    assert.deepEqual(
      report.files.map(({ path: filePath }) => filePath).sort(),
      expectedFiles,
      "npm tar surface differs from the built package",
    );
    assert(report.size <= 250_000, `packed size ${report.size} exceeds 250000`);
    assert(
      report.unpackedSize <= 1_000_000,
      `unpacked size ${report.unpackedSize} exceeds 1000000`,
    );

    const archivePath = path.join(packDirectory, report.filename);
    const consumerDirectory = path.join(temporaryRoot, "consumer");
    fs.mkdirSync(consumerDirectory);
    fs.writeFileSync(
      path.join(consumerDirectory, "package.json"),
      `${JSON.stringify({ name: "package-smoke", private: true, type: "module" }, null, 2)}\n`,
    );
    run(
      "npm",
      [
        "install",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "--package-lock=false",
        archivePath,
      ],
      { cwd: consumerDirectory },
    );

    const runtimeSource = `
    import assert from "node:assert/strict";
    import {
      Color,
      Game,
      GameVariant,
      resolveMatch,
    } from ${JSON.stringify(packageName)};
    import * as api from ${JSON.stringify(packageName)};
    import * as rules from ${JSON.stringify(packageName + "/rules")};

    assert.deepEqual(Object.keys(api).sort(), ${JSON.stringify(expectedRuntimeExports)});
    assert.deepEqual(Object.keys(rules).sort(), Object.keys(api).sort());
    assert.equal(Game.name, "Game");
    assert.equal(rules.Game.name, "Game");
    assert.equal(resolveMatch.name, "resolveMatch");
    assert.equal(Color.White, "white");
    assert.equal(GameVariant.Classic, "Classic");

    const game = new Game({ variant: GameVariant.Classic });
    assert(game instanceof rules.Game, "the default Game must extend the installed rules Game");
    assert.equal(api.GameVariant, rules.GameVariant);
    assert.equal(api.resolveMatch, rules.resolveMatch);
    const openingFen = game.toFen();
    const output = game.playFen("l10,5;l9,4");
    assert.equal(output.kind, "complete");
    assert(output.events.length > 0, "representative move emitted no events");
    assert.notEqual(game.toFen(), openingFen, "representative move did not update the game");
    assert.equal(Game.fromFen(game.toFen())?.toFen(), game.toFen());
    const replay = new rules.Game();
    assert(!(replay instanceof Game));
    assert.equal("suggestMove" in replay, false);
    assert.equal(game.isLaterThan(replay), true);
    assert.equal(replay.isLaterThan(game), false);
    assert.deepEqual(replay.playFen(output.inputFen), output);
    assert.equal(replay.toFen(), game.toFen());
    for (const current of [game, replay]) {
      const Class = current.constructor;
      const restored = Class.fromFen(current.toFen());
      const previous = current.previousTurn(current.takebackFens);
      assert(restored instanceof Class);
      assert(previous instanceof Class);
      assert(restored instanceof rules.Game);
      assert(previous instanceof rules.Game);
      assert.equal(previous.toFen(), openingFen);
      assert.equal("suggestMove" in restored, Class === Game);
      assert.equal("suggestMove" in previous, Class === Game);
    }
    assert.deepEqual(
      resolveMatch({
        white: { fen: openingFen, moves: [] },
        black: { fen: openingFen, moves: [] },
      }),
      { kind: "ongoing" },
    );

    const proGame = new Game({ variant: GameVariant.Classic });
    const proSourceFen = proGame.toFen();
    const proSuggestion = proGame.suggestMove("pro");
    assert(proSuggestion !== undefined, "Pro produced no opening move");
    assert.equal(proGame.preview(proSuggestion.inputs).kind, "complete");
    assert.equal(proGame.toFen(), proSourceFen, "Pro mutated the source game");
    assert.throws(
      () => proGame.suggestMove("random"),
      /unsupported automove preference: random/,
    );
  `;
    fs.writeFileSync(path.join(consumerDirectory, "runtime.mjs"), runtimeSource);
    run(process.execPath, ["runtime.mjs"], { cwd: consumerDirectory });

    fs.writeFileSync(
      path.join(consumerDirectory, "consumer.ts"),
      `
      import {
        Color,
        Game,
        GameVariant,
        resolveMatch,
        type AvailableMoveCounts,
        type BoardItem,
        type Color as PlayerColor,
        type GameEvent,
        type Input,
        type InputResolution,
        type Mana,
        type Mon,
        type Position,
        type Square,
      } from ${JSON.stringify(packageName)};
      import {
        Game as RulesGame,
        type Input as RulesInput,
        resolveMatch as resolveRulesMatch,
      } from ${JSON.stringify(packageName + "/rules")};

      const game: Game = new Game({ variant: GameVariant.Classic });
      function fenOf(value: RulesGame | string): string {
        return value instanceof RulesGame ? value.toFen() : value.trim();
      }
      fenOf(game);
      const color: PlayerColor = game.activeColor;
      const position: Position = { row: 10, column: 5 };
      const inputs: Input[] = [
        { kind: "position", position },
        { kind: "position", position: { row: 9, column: 4 } },
      ];
      const result = game.play(inputs);
      const resolution: InputResolution = game.preview([]);
      const counts: AvailableMoveCounts = game.availableMoveCounts();
      const item: BoardItem | undefined = game.itemAt(position);
      const square: Square = game.squareAt(position);
      const mana: Mana = { kind: "supermana" };
      const mon: Mon = {
        kind: "demon",
        color: Color.White,
        cooldown: 0,
      };
      const event: GameEvent | undefined =
        result.kind === "complete" ? result.events[0] : undefined;
      const submission = {
        white: { fen: game.toFen(), moves: [] },
        black: { fen: game.toFen(), moves: [] },
      };
      resolveMatch(submission);
      resolveRulesMatch(submission);
      game.suggestMove("pro");
      Game.fromFen(game.toFen())?.suggestMove("fast");
      game.previousTurn([])?.suggestMove("normal");
      const rulesInputs: readonly RulesInput[] = inputs;
      const replay: RulesGame = new RulesGame({ variant: GameVariant.Classic });
      const replayResolution: InputResolution = replay.preview(rulesInputs);
      replay.play(rulesInputs);
      replay.isLaterThan(game);
      game.isLaterThan(replay);
      const noSearch: "suggestMove" extends keyof RulesGame ? never : true = true;
      void replayResolution;
      void noSearch;
      game.canTakeback(Color.White);
      void color;
      void result;
      void resolution;
      void counts;
      void item;
      void square;
      void mana;
      void mon;
      void event;
    `,
    );
    fs.writeFileSync(
      path.join(consumerDirectory, "compare.ts"),
      `
      import { Game } from ${JSON.stringify(packageName)};

      const game = new Game();
      export const compare = game.isLaterThan.bind(game);
    `,
    );
    const tsc = [
      path.join(toolingRoot, "node_modules", "typescript", "bin", "tsc"),
      "--ignoreConfig",
      "--lib",
      "ES2020,DOM",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      "--strict",
      "--target",
      "ES2020",
    ];
    run(process.execPath, [...tsc, "--noEmit", "consumer.ts"], {
      cwd: consumerDirectory,
    });
    // Importing the rules subpath in the same program can mask an unnameable type.
    run(
      process.execPath,
      [...tsc, "--declaration", "--emitDeclarationOnly", "compare.ts"],
      { cwd: consumerDirectory },
    );
    const declaration = fs.readFileSync(
      path.join(consumerDirectory, "compare.d.ts"),
      "utf8",
    );
    assert(
      declaration.includes(`import("${packageName}").RulesGame`),
      "isLaterThan must emit a portable type from the root entry",
    );

    fs.writeFileSync(
      path.join(consumerDirectory, "commonjs.cjs"),
      `require(${JSON.stringify(packageName)});\n`,
    );
    const commonJsResult = spawnSync(process.execPath, ["commonjs.cjs"], {
      cwd: consumerDirectory,
      encoding: "utf8",
    });
    assert.notEqual(
      commonJsResult.status,
      0,
      "CommonJS require unexpectedly loaded the ESM-only package",
    );
    assert.match(
      commonJsResult.stderr,
      /ERR_PACKAGE_PATH_NOT_EXPORTED|No "exports" main defined/u,
      "CommonJS require failed for an unexpected reason",
    );

    fs.writeFileSync(
      path.join(consumerDirectory, "browser.ts"),
      `
      import {
        Game,
        GameVariant,
      } from ${JSON.stringify(packageName)};
      const game = new Game({ variant: GameVariant.Classic });
      const openingFen = game.toFen();
      const suggestion = game.suggestMove("pro");
      const packedSuggestion = game.suggestMove("fast");
      document.body.dataset["openingFen"] = openingFen;
      document.body.dataset["suggestion"] =
        suggestion?.inputFen ?? "";
      document.body.dataset["previewKind"] =
        suggestion === undefined ? "" : game.preview(suggestion.inputs).kind;
      document.body.dataset["packedSuggestion"] =
        packedSuggestion?.inputFen ?? "";
      document.body.dataset["packedPreviewKind"] =
        packedSuggestion === undefined
          ? ""
          : game.preview(packedSuggestion.inputs).kind;
      document.body.dataset["sourceFenAfter"] = game.toFen();
    `,
    );
    fs.writeFileSync(
      path.join(consumerDirectory, "worker.ts"),
      `
      import {
        Game,
        GameVariant,
      } from ${JSON.stringify(packageName)};
      self.onmessage = () => {
        const game = new Game({ variant: GameVariant.Classic });
        const openingFen = game.toFen();
        const suggestion = game.suggestMove("pro");
        const packedSuggestion = game.suggestMove("normal");
        postMessage({
          openingFen,
          packedPreviewKind:
            packedSuggestion === undefined
              ? ""
              : game.preview(packedSuggestion.inputs).kind,
          packedSuggestion: packedSuggestion?.inputFen ?? "",
          previewKind:
            suggestion === undefined ? "" : game.preview(suggestion.inputs).kind,
          sourceFenAfter: game.toFen(),
          suggestion: suggestion?.inputFen ?? "",
        });
      };
    `,
    );
    const bundleForBrowser = async (entryPoint) => {
      const result = await build({
        absWorkingDir: consumerDirectory,
        entryPoints: [entryPoint],
        bundle: true,
        format: "iife",
        logLevel: "silent",
        platform: "browser",
        target: "es2020",
        write: false,
      });
      assert.equal(result.outputFiles.length, 1, `${entryPoint} bundle is missing`);
      return result.outputFiles[0].text;
    };

    const classicOpening = "l10,4;l9,4";
    const browserDataset = {};
    runInNewContext(await bundleForBrowser("browser.ts"), {
      document: { body: { dataset: browserDataset } },
      performance: { now: () => 0 },
      WeakRef: undefined,
    });
    assert.match(
      browserDataset.openingFen ?? "",
      /^0 0 w /u,
      "browser bundle did not initialize a game",
    );
    assert.equal(
      browserDataset.suggestion,
      classicOpening,
      "browser Pro suggestion diverged from the current opening decision",
    );
    assert.equal(
      browserDataset.previewKind,
      "complete",
      "browser Pro suggestion was not applicable",
    );
    assert.equal(
      browserDataset.packedSuggestion,
      classicOpening,
      "browser Fast suggestion diverged from the current opening decision",
    );
    assert.equal(
      browserDataset.packedPreviewKind,
      "complete",
      "browser Fast suggestion without WeakRef was not applicable",
    );
    assert.equal(
      browserDataset.sourceFenAfter,
      browserDataset.openingFen,
      "browser Pro mutated the source game",
    );

    const workerScope = {};
    let workerMessage;
    runInNewContext(await bundleForBrowser("worker.ts"), {
      performance: { now: () => 0 },
      postMessage(value) {
        workerMessage = value;
      },
      self: workerScope,
      WeakRef: undefined,
    });
    assert.equal(
      typeof workerScope.onmessage,
      "function",
      "worker bundle did not install its message handler",
    );
    workerScope.onmessage();
    assert.match(
      workerMessage?.openingFen ?? "",
      /^0 0 w /u,
      "worker bundle did not initialize a game",
    );
    assert.equal(
      workerMessage?.suggestion,
      classicOpening,
      "worker Pro suggestion diverged from the current opening decision",
    );
    assert.equal(
      workerMessage?.previewKind,
      "complete",
      "worker Pro suggestion was not applicable",
    );
    assert.equal(
      workerMessage?.packedSuggestion,
      classicOpening,
      "worker Normal suggestion diverged from the current opening decision",
    );
    assert.equal(
      workerMessage?.packedPreviewKind,
      "complete",
      "worker Normal suggestion without WeakRef was not applicable",
    );
    assert.equal(
      workerMessage?.sourceFenAfter,
      workerMessage?.openingFen,
      "worker Pro mutated the source game",
    );

    console.log(
      `mons-rules ESM package passed: packed=${report.size} unpacked=${report.unpackedSize}`,
    );
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
}
