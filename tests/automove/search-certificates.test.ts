import { describe, expect, it } from "vitest";

import { moveToInputs, tryLoadPosition } from "../../src/automove/bridge.js";
import { WIN_VALUE } from "../../src/automove/evaluation.js";
import { FastSearcher } from "../../src/automove/search.js";
import { MAX_PLY } from "../../src/automove/search-tuning.js";
import {
  PACKED_SELECTION_PROFILES,
  type AutomovePreference,
} from "../../src/automove/selector.js";
import { inputArrayFen, parseInputArrayFen } from "../../src/engine/codec/input.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { HALF_POINT_SCOUT_FEN, THREE_PUSH_FINISH_FEN } from "./test-helper.js";

const TERMINAL_SCOUT_FEN =
  "4 4 b 0 0 0 0 0 10 n03y1xn07/n07e0xn03/n07xxmn01xxmn01/n03xxmxxmn02a0xn03/n05xxmd0xn01s0xn02/n06xxUn04/n03xxMn02D0xn04/n04xxMxxMn01xxMn01xxMn01/n07Y0xn01S0xn01/n11/n03E0xA0xn06";
const SELECTIVE_SCOUT_FEN =
  "4 3 w 0 0 2 0 0 23 n06a1xn03d0x/n09D0mn01/n01xxmn01xxmn03xxmn03/n04s0xn02Y0xn03/n11/y0xn05E0xn04/n05e0xn05/n06xxMn04/n11/n05A0xn05/n06S0xn04";
const CHALLENGER_FEN =
  "0 0 w 0 0 0 1 0 7 n01xxmn01y0xn01d1xn01e0xn03/n11/n07Y0xn03/n03xxUn02xxmn04/n03xxma0xxxmn01xxmn03/n11/n03xxMs0xxxMn05/n06xxMn01xxMn02/n03xxMD0xA0xn05/n06S0xn04/n03E0xn07";
const TIMED_CERTIFICATE_FEN =
  "4 3 w 0 0 0 0 0 23 n06a1xn03d0x/n08D0mn02/n01xxmn01xxmn03xxmn03/n04s0xn06/n08Y0xn02/y0xn05E0xn04/n05e0xn05/n06xxMn04/n11/n05A0xn05/n06S0xn04";
const WIDENING_FEN =
  "2 1 w 0 0 0 1 0 9 n11/n11/n03s0xn02a0xxxmn03/n04xxmd0xn05/n05xxmn01xxmn03/n10e0x/n03xxMn01xxMn01xxMn03/n03y0xn07/n02xxMn08/n08xxMn02/D0xn02E0xA0xn01S1xY0xn03";
const DELIVERY_AND_ASSIST_FEN =
  "2 3 b 0 0 0 0 0 12 n03y0xn02a0xe0xn03/n02d0mn05xxmn02/n11/n11/n05xxmn01xxmn03/n03s0xn06Y0B/n04E0xn06/n06xxMS0xn03/n03xxMn07/n02xxMn08/D0xn03A0xn06";
const OMITTED_MANA_DEFENSE_FEN =
  "4 0 w 1 0 5 0 0 3 y0xn01xxMn08/D0MxxmxxMn08/n11/n11/n11/n05xxMn05/n11/n11/n11/n11/n11";

function loaded(fen: string) {
  const game = MonsGame.fromFen(fen, false);
  if (game === undefined) throw new Error("certificate fixture must parse");
  const searcher = new FastSearcher();
  if (!tryLoadPosition(searcher.root, game, 40)) {
    throw new Error("certificate fixture must load");
  }
  return { game, searcher };
}

function search(fen: string, mode: AutomovePreference, maxNodes: number) {
  const { game, searcher } = loaded(fen);
  const profile = PACKED_SELECTION_PROFILES[mode];
  const outcome = searcher.search(
    { ...profile.limits, maxNodes },
    () => false,
    profile.weights,
  );
  expect(outcome.supported).toBe(true);
  expect(game.fork().processInput(moveToInputs(outcome.move), false, false).kind).toBe(
    "events",
  );
  expect(game.fen()).toBe(fen);
  return outcome;
}

describe("packed search result certificates", () => {
  it.each(["fast", "normal", "pro"] as const)(
    "verifies a Drainer delivery and a Spirit assist before claiming a win in %s",
    (mode) => {
      const boundary = mode === "pro" ? 336 : 350;
      const before = search(DELIVERY_AND_ASSIST_FEN, mode, boundary - 1);
      expect(before.depth).toBe(2);
      expect(before.score).toBeLessThan(WIN_VALUE - MAX_PLY);

      const { game, searcher } = loaded(DELIVERY_AND_ASSIST_FEN);
      const { limits, weights } = PACKED_SELECTION_PROFILES[mode];
      const shallow = searcher.search(
        { ...limits, maxDepth: 6, maxNodes: 8_000 },
        () => false,
        weights,
      );
      expect(shallow.score).toBeLessThan(WIN_VALUE - MAX_PLY);
      const player = game.activeColor;
      for (let ply = 0; ply < 7; ply += 1) {
        expect(game.activeColor).toBe(player);
        expect(tryLoadPosition(searcher.root, game, 40)).toBe(true);
        const maxNodes = ply === 0 ? boundary : 2_048;
        const result = searcher.search({ ...limits, maxNodes }, () => false, weights);
        expect(result.score).toBe(WIN_VALUE - 6 + ply);
        expect(result.depth).toBe(7 - ply);
        expect(game.processInput(moveToInputs(result.move), false, false).kind).toBe(
          "events",
        );
      }
      expect(game.winnerColor()).toBe(player);
    },
  );

  it("keeps the winning continuation after a different first step in game 933", () => {
    const fen =
      "4 3 b 0 0 1 0 1 14 n02D0xy1xn05d0xn01/n02E0xn08/n04xxma0xs0xn01xxmn02/n08xxmn02/n06S0xn04/n07e0xn03/n03xxMA0xxxMn05/n06xxMn04/n11/n07Y0xn03/n11";
    const { game, searcher } = loaded(fen);
    const { limits, weights } = PACKED_SELECTION_PROFILES.fast;
    for (let ply = 0; ply < 7; ply += 1) {
      expect(game.activeColor).toBe("black");
      expect(tryLoadPosition(searcher.root, game, 40)).toBe(true);
      const result = searcher.search(limits, () => false, weights);
      expect(result.score).toBeGreaterThanOrEqual(WIN_VALUE - MAX_PLY);
      expect(game.processInput(moveToInputs(result.move), false, false).kind).toBe(
        "events",
      );
    }
    expect(game.winnerColor()).toBe("black");
  });

  it("does not count the opponent's win after a blocked delivery ends the turn", () => {
    const fen =
      "4 4 w 0 0 4 0 0 9 a0xn08xxmn01/n01D0Mn09/n11/n11/n11/n11/n11/n11/n11/n11/n11";
    const outcome = search(fen, "fast", 2_048);
    expect(outcome.score).toBe(-WIN_VALUE + 1);
    const { game } = loaded(fen);
    expect(game.processInput(moveToInputs(outcome.move), false, false).kind).toBe(
      "events",
    );
    expect(game.activeColor).toBe("black");
    const reply = parseInputArrayFen("l0,9;l0,10");
    if (reply === undefined) throw new Error("winning reply must parse");
    expect(game.processInput(reply, false, false).kind).toBe("events");
    expect(game.winnerColor()).toBe("black");
  });

  it("does not certify a cross-turn scout that omits a legal early mana defense", () => {
    const outcome = search(OMITTED_MANA_DEFENSE_FEN, "fast", 18_968);
    expect(outcome.score).toBeLessThan(WIN_VALUE - MAX_PLY);
    expect(outcome.depth).toBe(7);

    const { game } = loaded(OMITTED_MANA_DEFENSE_FEN);
    for (const inputFen of ["l0,2;l1,3", "l1,1;l2,2"]) {
      const input = parseInputArrayFen(inputFen);
      if (input === undefined) throw new Error("defense input must parse");
      expect(game.processInput(input, false, false).kind).toBe("events");
    }
    expect(game.activeColor).toBe("white");
    expect(game.winnerColor()).toBeUndefined();
  });

  it.each(["fast", "normal", "pro"] as const)(
    "keeps an unverified win below the terminal band and plans when possible in %s",
    (mode) => {
      const tactical = search(OMITTED_MANA_DEFENSE_FEN, mode, 20_480);
      expect(tactical.nodes).toBe(20_480);
      expect(tactical.score).toBeLessThan(WIN_VALUE - MAX_PLY);

      const { maxNodes } = PACKED_SELECTION_PROFILES[mode].limits;
      const outcome = search(OMITTED_MANA_DEFENSE_FEN, mode, maxNodes);
      expect(outcome.nodes).toBeGreaterThan(maxNodes / 8);
      expect(outcome.depth).toBe(1);
      expect(outcome.score).toBeLessThan(WIN_VALUE - MAX_PLY);
    },
    15_000,
  );

  it.each(["fast", "normal", "pro"] as const)(
    "retains a same-turn terminal scout only after its proof completes in %s",
    (mode) => {
      const boundary = mode === "pro" ? 200 : 210;
      const before = search(TERMINAL_SCOUT_FEN, mode, boundary - 1);
      expect(before.score).toBeLessThan(WIN_VALUE - MAX_PLY);

      for (const maxNodes of [
        boundary,
        PACKED_SELECTION_PROFILES[mode].limits.maxNodes,
      ]) {
        const outcome = search(TERMINAL_SCOUT_FEN, mode, maxNodes);
        expect(outcome.move).not.toBe(before.move);
        expect(outcome.score).toBeGreaterThanOrEqual(WIN_VALUE - MAX_PLY);
        expect(Number.isInteger(outcome.score)).toBe(true);
        expect(outcome.depth).toBe(2);
        expect(outcome.nodes).toBe(boundary);

        const { game } = loaded(TERMINAL_SCOUT_FEN);
        const winner = game.activeColor;
        expect(game.processInput(moveToInputs(outcome.move), false, false).kind).toBe(
          "events",
        );
        expect(game.activeColor).toBe(winner);
        expect(game.winnerColor()).toBeUndefined();
        const continuation = parseInputArrayFen("l1,9;l0,10");
        if (continuation === undefined) throw new Error("winning reply must parse");
        expect(game.processInput(continuation, false, false).kind).toBe("events");
        expect(game.winnerColor()).toBe(winner);
      }
    },
  );

  it("keeps a played win after pruning a different branch of the same turn", () => {
    const before = search(SELECTIVE_SCOUT_FEN, "fast", 6_719);
    expect(inputArrayFen(moveToInputs(before.move))).toBe("l1,9;l1,10");
    expect(before.score).toBeLessThan(WIN_VALUE - MAX_PLY);
    expect(before.depth).toBe(2);

    const result = search(SELECTIVE_SCOUT_FEN, "fast", 6_720);
    expect(result.score).toBe(WIN_VALUE - 2);
    expect(result.depth).toBe(3);
    const { game } = loaded(SELECTIVE_SCOUT_FEN);
    const player = game.activeColor;
    const first = inputArrayFen(moveToInputs(result.move));
    for (const step of [first, "l2,8;l0,10", "l1,9;l0,10"]) {
      const input = parseInputArrayFen(step);
      if (!input) throw new Error("winning move must parse");
      expect(game.activeColor).toBe(player);
      expect(game.processInput(input, false, false).kind).toBe("events");
    }
    expect(game.winnerColor()).toBe(player);
  });

  it("keeps the incumbent when a nonterminal half-point scout cannot finish re-search", () => {
    const outcome = search(HALF_POINT_SCOUT_FEN, "pro", 12_397);
    expect(inputArrayFen(moveToInputs(outcome.move))).toBe("l0,4;l1,3");
    expect(outcome.score).toBe(-22_974.5);
    expect(outcome.depth).toBe(5);
    const verified = search(HALF_POINT_SCOUT_FEN, "pro", 12_398);
    expect(inputArrayFen(moveToInputs(verified.move))).toBe("l0,5;l1,4");
    expect(verified.depth).toBe(outcome.depth);
  });

  it("keeps the completed incumbent when aspiration widening is interrupted", () => {
    const outcome = search(WIDENING_FEN, "fast", 564);
    expect(inputArrayFen(moveToInputs(outcome.move))).toBe("l10,3;l9,3");
    expect(outcome.depth).toBe(3);
  });

  it.each(["fast", "normal"] as const)(
    "keeps the last completed %s iteration when a deeper challenger finishes",
    (mode) => {
      const boundary = mode === "fast" ? 9_746 : 9_090;
      const before = search(CHALLENGER_FEN, mode, boundary - 1);
      const after = search(CHALLENGER_FEN, mode, boundary);
      expect(before.move).toBe(12_670_796);
      expect(after.move).toBe(before.move);
      expect(after.score).toBe(before.score);
      expect(after.depth).toBe(before.depth);
    },
  );

  it.each(["fast", "normal"] as const)(
    "retains the last completed %s iteration when the cooperative deadline expires",
    (mode) => {
      const { searcher } = loaded(CHALLENGER_FEN);
      const profile = PACKED_SELECTION_PROFILES[mode];
      searcher.search(
        { ...profile.limits, maxDepth: 2, maxNodes: 100_000 },
        () => false,
        profile.weights,
      );
      let checks = 0;
      const outcome = searcher.search(
        { ...profile.limits, maxNodes: 100_000 },
        () => ++checks === 5,
        profile.weights,
      );
      expect(checks).toBe(5);
      expect(outcome.move).toBe(12_670_796);
      expect(outcome.supported).toBe(true);
      expect(outcome.depth).toBe(3);
    },
  );

  it.each([
    {
      number: 95,
      fen: "2 2 b 1 0 5 1 0 16 n10D0x/n04s0xn02e0xn03/n03xxma0xd0Mn01xxmn03/n03xxmn01xxmn05/n01E0xn09/n11/n03xxMA0xn02y0xn03/n05S0xn05/n08xxMn02/n08xxMn02/n01xxMn05Y0xn03",
      loss: "l2,3;l1,2",
      reply:
        "l7,5;l6,6 l6,6;l5,7 l5,7;l4,8 l4,8;l2,7;l2,8 l4,8;l2,8;l1,9 l0,10;l1,9 l1,9;l0,10 l10,1;l10,0",
    },
    {
      number: 175,
      fen: "3 2 b 1 0 5 1 0 10 n03y0xn03e0xn01xxmd0x/n02xxmn03s0xn04/n05a0xn05/n02xxmn08/n05xxmn01xxmn03/E0xn10/n05xxMn05/n09Y0xn01/n03xxMn01A0xS0xxxMn03/n11/D0xn10",
      loss: "l3,2;l2,2",
      reply:
        "l8,6;l7,5 l7,5;l6,4 l6,4;l5,4 l5,4;l4,4 l4,4;l3,3 l3,3;l1,2;l1,1 l3,3;l1,1;l0,0",
    },
    {
      number: 762,
      fen: "3 2 w 1 0 5 0 1 15 n05d1xn03xxmn01/n02xxmn08/n11/n01xxmn02e0xa0xn05/n02S0xn02s0xn01xxmn03/y0xn05xxmn04/n05xxMn05/n02xxMn01xxMn06/n01E0xn06Y0xn02/n06A0xn02D0xn01/n11",
      loss: "l7,2;l8,2",
      reply: "l4,5;l5,4 l5,4;l6,3 l6,3;l8,2;l9,1 l6,3;l7,2 l7,2;l9,1;l10,0 l0,9;l0,10",
    },
    {
      number: 952,
      fen: "0 2 w 1 0 5 0 1 13 n03y0xn05xxmn01/n01xxmxxmn08/n11/n05s0xn05/n04a0xxxmn01xxmn03/n10e0x/n01D0xE0xn08/n02A0xn01xxMxxMn05/n04xxUY0xxxMn02xxMn01/n03S0xn07/d0xn10",
      loss: "l8,6;l7,7",
      reply:
        "l3,5;l4,6 l4,6;l5,7 l5,7;l6,8 l6,8;l8,9;l9,10 l6,8;l7,9 l7,9;l9,10;l10,10 l0,9;l0,10",
    },
    {
      number: 1278,
      fen: "3 1 b 1 0 5 1 0 12 n07e1xn03/n11/n03xxmn07/n03a0xn07/n02s0xxxmd0xxxmn01xxmn03/n03xxMn07/n05xxMn05/n03y0xxxMS0xn01Y0xxxMn02/n04A0xn06/n11/n02E0xn02D1xn05",
      loss: "l2,3;l1,2",
      reply:
        "l7,5;l6,4 l6,4;l6,3 l6,3;l5,2 l5,2;l4,1 l4,1;l3,1 l3,1;l1,2;l1,1 l3,1;l1,1;l0,0",
    },
  ])(
    "keeps a defense at the fifth Fast check in game $number",
    ({ fen, loss, reply }) => {
      const { game, searcher } = loaded(fen);
      const { limits, weights } = PACKED_SELECTION_PROFILES.fast;
      function losesToReply(move: string) {
        const line = game.fork();
        const first = parseInputArrayFen(move);
        if (!first) throw new Error("invalid mana move");
        expect(line.processInput(first, false, false).kind).toBe("events");
        const attacker = line.activeColor;
        expect(attacker).not.toBe(game.activeColor);
        for (const step of reply.split(" ")) {
          const input = parseInputArrayFen(step);
          if (!input) throw new Error("invalid reply");
          if (
            line.activeColor !== attacker ||
            line.processInput(input, false, false).kind !== "events"
          )
            break;
          if (line.winnerColor() === attacker) return true;
        }
        return false;
      }
      expect(losesToReply(loss)).toBe(true);
      const full = searcher.search(limits, () => false, weights);
      expect(losesToReply(inputArrayFen(moveToInputs(full.move)))).toBe(false);
      let checks = 0;
      const limited = searcher.search(limits, () => ++checks === 5, weights);
      expect(limited.nodes).toBeLessThanOrEqual(5 * 2_048);
      expect(losesToReply(inputArrayFen(moveToInputs(limited.move)))).toBe(false);
    },
  );

  it.each([
    {
      phase: "pool finish with three Spirit pushes",
      fen: THREE_PUSH_FINISH_FEN,
      maxDepth: 40,
      check: 1,
      nodes: 2_364,
    },
    {
      phase: "pool retry after clearing the scoring square",
      fen: "2 2 w 0 0 1 0 0 31 n07e1xn03/n09xxmn01/n02a0xn08/n11/n11/n03s0xn01xxUy0xn04/n01S0xn04Y0xn04/n03A0xn07/n01d0mD0mn08/n01xxMn06xxMn02/E0xxxMn09",
      maxDepth: 40,
      check: 1,
      nodes: 3_367,
    },
    {
      phase: "winning scout",
      fen: TIMED_CERTIFICATE_FEN,
      maxDepth: 9,
      check: 16,
      nodes: 34_220,
    },
    {
      phase: "pool delivery with two Spirit pushes",
      fen: "3 2 w 0 0 0 1 0 17 n01xxmn04a0xn03d0x/n11/n06xxmn04/n02xxmy0xn07/n04xxms0xn02D0Un02/n11/n06A0xn03e0x/n04xxMn01xxMn04/n02xxMn08/n03E0xn07/n06S0xY0xn03",
      maxDepth: 40,
      check: 1,
      nodes: 2_274,
    },
    {
      phase: "same-turn finish",
      fen: "2 3 b 1 0 2 0 1 12 n07e0xn03/n11/n03s0xn03xxmn03/n02y0xn02a0xn05/n03xxmn01xxmn05/n07xxmn01Y0xn01/n06S0xn04/n02d0Mn08/n06xxMn04/n09D0Mn01/n03E0xA0xn06",
      maxDepth: 40,
      check: 1,
      nodes: 2_049,
    },
  ])("honors the deadline just before a $phase", ({ fen, maxDepth, check, nodes }) => {
    const profile = PACKED_SELECTION_PROFILES.fast;
    const outcomes = [check, check + 1].map((stopAtCheck) => {
      const { searcher } = loaded(fen);
      searcher.search(
        { ...profile.limits, maxDepth: 2, maxNodes: 100_000 },
        () => false,
        profile.weights,
      );
      let checks = 0;
      const outcome = searcher.search(
        { ...profile.limits, maxDepth, maxNodes: 100_000 },
        () => ++checks === stopAtCheck,
        profile.weights,
      );
      return { outcome, checks };
    });
    const before = outcomes[0];
    const after = outcomes[1];
    if (before === undefined || after === undefined) throw new Error("missing run");
    expect(before.checks).toBe(check);
    expect(before.outcome.nodes).toBe(check * 2_048);
    expect(before.outcome.score).toBeLessThan(WIN_VALUE - MAX_PLY);
    expect(after.checks).toBe(check);
    expect(after.outcome.score).toBeGreaterThanOrEqual(WIN_VALUE - MAX_PLY);
    expect(after.outcome.depth).toBe(WIN_VALUE - after.outcome.score + 1);
    expect(after.outcome.move).not.toBe(before.outcome.move);
    expect(after.outcome.nodes).toBe(nodes);
  });
});
