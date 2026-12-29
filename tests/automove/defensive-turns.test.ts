import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { moveToInputs, tryLoadPosition } from "../../src/automove/bridge.js";
import { FastSearcher } from "../../src/automove/search.js";
import { PACKED_SELECTION_PROFILES } from "../../src/automove/selector.js";
import { inputArrayFen } from "../../src/engine/codec/input.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { Game } from "../../src/entrypoints/mons-rules.js";

const game548 =
  "1 4 w 1 0 2 0 0 17 n10d0x/n04s0xn06/n06a0xn04/n06xxmxxmn03/n02y0xn03S0xn04/n11/n03xxMn01xxMn05/n11/n05xxmn01xxMn01Y0xn01/n04e0xn06/n01xxMn01E0xA0xD1xn05";

const game665 =
  "4 4 b 1 0 3 0 0 22 n10d0x/n06a0xn01S0xn02/n02xxmn08/n11/n11/n03s0xn07/n05xxMn05/n11/n07xxMn01e0xn01/n02xxMn01A0xD0mn05/y0xn02E1xn03Y0xn03";

const game691 =
  "3 4 w 1 0 4 1 1 11 n03y0xn02a2xn03d0x/n11/n06s0xn04/n06xxmn01xxmn02/n01E0xn01xxmn07/n09Y0xe0x/n05xxMn05/n04xxMn06/n07xxMn03/n06S0xn04/D0xn01A0xn08";

const game711 =
  "4 3 b 0 0 4 0 0 12 n10d0x/n11/n03xxmn03a0xe0xn02/n11/n05xxmn05/n02y0xn07Y0x/n03xxMn01s0xn05/n11/n02xxMn01S0xxxMn05/n05A0xn05/E0xn04D1xn05";

const game803 =
  "1 3 w 1 0 4 1 0 13 n11/n11/n03xxmn03e0xn03/n03s0xa0xn06/n03d0xy0xxxmxxmn04/n08S0xn02/n02E0xxxMn01xxMn05/n04xxMn06/n06A0xxxMn03/n10D0m/n07Y0xn03";

const game1133 =
  "4 2 b 0 0 0 0 0 18 n03y1xn06d0x/n01xxmxxmn01s0xn06/n05a0xn02xxmn02/n11/n05xxmn01xxmn03/n06Y0xn04/n01E0xn02xxMn04e0xn01/n11/n11/n02xxMn01S0xn06/n04A1xD1xn05";

const paired1063 =
  "3 3 w 0 0 3 0 0 15 n04s1xn06/n02xxmn06d0xn01/n02xxmn06xxmn01/n07a0xn03/n01y0xn03xxmn05/n03E0xe0xn06/n03xxMn01S0xn05/n06xxMn04/n08xxMn02/n11/n04A0xD1xn02Y0xn02";

const paired1073 =
  "2 2 w 1 0 3 0 0 17 n02xxmn08/xxmn09e0x/n07Y0xn03/n04s0xd0mn02xxUn02/n05xxmS0xn04/n01y0xn09/n04xxMa0xn01A0xn03/n11/n08xxMn02/n08xxMn02/E0xxxMn03D1xn05";

const paired1220 =
  "0 3 w 1 0 2 0 0 13 n11/n02y0xn04e0xn03/n07xxmxxmn02/n03D0mxxma0xn05/d0xn03A0xY0xn05/n01s0xn08xxQ/n05xxMn01xxMn03/n02S0xn08/n01xxMn06xxMn02/n02xxME0xn07/n11";

const rotated1220 =
  "3 0 b 1 0 2 0 0 14 n11/n07e0xxxmn02/n02xxmn06xxmn01/n08s0xn02/n03xxmn01xxmn05/xxQn08S0xn01/n05y0xa0xn03D0x/n05A0xxxMd0Mn03/n02xxMxxMn07/n03E0xn04Y0xn02/n11";

const losingFirstMoves = [
  {
    source: "game 711 after 81 plies",
    fen: game711,
    loss: "l6,5;l4,5;l4,6 l0,10;l1,9 l2,3;l1,2",
    reply: "l8,4;l8,2;l9,1 l10,0;l9,0 l9,1;l10,0",
  },
  {
    source: "paired start 1059 after 35 plies",
    fen: "3 1 b 1 0 4 0 0 10 n11/n02xxms0xn04xxmn02/n03y0xn07/n11/n04a0xxxmn01xxmn03/E0xn03D0xd0xn04e0x/n03xxMn01xxMn05/n05S0xn02xxMn02/n08xxMn02/n08Y0xn02/n04A0xn06",
    loss: "l2,3;l3,2 l4,5;l3,4",
    reply: "l7,5;l5,4;l4,3 l4,3;l3,4 l3,4;l2,3 l2,3;l1,2 l1,2;l1,1 l1,1;l0,0",
  },
  {
    source: "game 252 after 112 plies",
    fen: "3 4 w 1 0 4 0 0 17 n03y0xn01d1xa0xn04/n04s0xn06/n01e0xn04Y0xn04/n05xxmxxmn04/n01E0xn09/n01xxMn09/n02S0xn04xxMn03/n11/n04A0xn06/n01xxMD0Mn08/n11",
    loss: "l9,2;l10,1 l9,1;l10,0",
    reply: "l1,4;l3,6;l2,7 l0,5;l1,6 l1,6;l2,7 l2,7;l1,8 l1,8;l0,9 l0,9;l0,10",
  },
  {
    source: "game 969 after 129 plies",
    fen: "3 4 w 1 0 4 0 1 19 n05d1xn01e2xn03/n10Y0x/n03a0xn03xxmn03/n03s0xn07/n05xxmn05/n01y0xn09/n03xxMxxMS0xxxMA0xn03/n11/n11/n08xxMn02/n03E0xn01D0xn05",
    loss: "l10,5;l9,6 l6,6;l7,7",
    reply: "l3,3;l3,4 l3,4;l2,5 l2,5;l2,7;l1,8 l2,5;l2,6 l2,6;l1,8;l0,9 l0,9;l0,10",
  },
  {
    source: "paired start 1495 after 70 plies",
    fen: "4 2 b 0 0 5 0 0 12 n10d0x/n11/n11/n04xxmn06/n04s0xa0xn05/y0xn05xxmxxmn02e0x/n04S0xn02xxMn03/n04xxMn06/n04A0xn01xxMn04/n03E0xn02Y0xn04/n05D1xn05",
    loss: "l4,4;l5,6;l4,7 l4,7;l3,8",
    reply: "l10,5;l9,5 l9,5;l8,6 l6,4;l8,6;l7,7 l7,7;l8,8 l8,8;l9,9 l9,9;l10,10",
  },
  {
    source: "game 342 after 109 plies",
    fen: "3 1 b 1 0 4 0 0 16 E0xn10/n04s0xn06/n01xxmn09/n04xxma0xxxmn04/n04d0xn02xxmn03/n11/n03xxMn01xxMn05/n03y0xn03Y0xn03/n05S0xn01D0xxxMn02/n02xxMn07e0x/n04A1xn06",
    loss: "l4,4;l5,3 l2,1;l1,2",
    reply: "l8,7;l8,8 l8,8;l9,9 l9,9;l10,10 l8,5;l9,4 l9,4;l9,2;l10,1 l10,1;l10,0",
  },
  {
    source: "paired start 1020 after 69 plies",
    fen: "3 4 b 1 0 4 0 0 16 n11/n11/n03y0xn07/n03a0xn02xxmn04/n04s0xn02xxmn03/n04d0xn01A0xD0xn01e0xn01/n05Y0xn05/n04xxMn06/n04S0xn02xxMn02xxm/n11/n03E0xn07",
    loss: "l5,4;l6,4 l8,10;l9,10",
    reply: "l8,4;l7,5 l7,5;l6,6 l6,6;l6,7 l6,7;l7,8 l7,8;l9,10;l10,10",
  },
  {
    source: "game 446 after 138 plies",
    fen: "3 3 b 1 0 4 0 0 20 n04s1xn02e0xn03/n05a0xn05/n01d0mn09/n05Y0xn05/n01xxmn09/n11/n09xxMn01/n08xxMn02/n04xxMn03y0xn02/n10D0M/n03E0xA2xn01S1xn04 9",
    loss: "l1,5;l2,4 l4,1;l3,0",
    reply: "l10,6;l9,7 l9,7;l7,8;l8,9 l9,10;l8,9 l8,9;l9,9 l9,9;l10,10 l9,10;l10,10",
  },
  {
    source: "paired start 1060 after 48 plies",
    fen: "3 3 b 1 0 4 0 0 12 n03y0xn07/n11/n11/n05xxmn01xxmn03/n03xxmn01d0Ms0xn04/xxQn01D0xn01a0xn01xxmn03e0x/n02A0xxxMS0xn06/n11/n11/n08xxMn02/n03E0xn03Y0xn03",
    loss: "l4,5;l4,4 l4,3;l3,4",
    reply: "l6,4;l5,2;l4,3 l4,3;l3,4 l3,4;l3,3 l3,3;l2,2 l2,2;l1,1 l1,1;l0,0",
  },
  {
    source: "game 803 after 87 plies",
    fen: game803,
    loss: "l9,10;l10,10 l5,8;l4,6;l5,7 l8,7;l8,8",
    reply: "l4,3;l5,4 l3,3;l5,4;l6,3 l6,3;l7,2 l7,2;l8,1 l8,1;l9,0 l9,0;l10,0",
  },
];

const spiritDetour846 =
  "l10,5;l9,4 l9,4;l8,3 l8,3;l7,2 l5,3;l7,2;l8,1 l8,1;l9,0 l9,0;l10,0";

const earlierDefenses = [
  {
    source: "opening 18 after 51 plies, blocking the Spirit exchange",
    fen: "2 0 b 1 0 2 1 0 8 n07e0xn03/n03xxmn01s0xn05/n05xxmn05/n11/n05d0UxxmS0xn03/n02y0xn01xxmn01a0xn04/n03D0xxxMn01xxMn04/n03xxMn01xxMn05/n11/n09xxMn01/n03E0xA2xn02Y0xn03 1",
    losses: ["l4,5;l5,5 l5,5;l4,5 l4,5;l5,4 l4,6;l3,7"],
    reply:
      "l4,7;l3,6 l3,6;l5,4;l4,5 l3,6;l5,4;l6,3 l6,3;l7,2 l7,2;l8,1 l8,1;l9,0 l9,0;l10,0 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 846 after 105 plies with both Drainers recovering",
    fen: "4 3 b 0 0 0 0 0 24 n05d1xn01e0xn01xxmn01/n11/n03xxmn03Y0xn03/n11/n04a0xn02xxmn03/n03S0xy0xn06/n06A0xn04/n11/n03xxMn02xxmn01xxMn02/n11/n01E0xn03D1xn04s0x",
    losses: [
      "l10,10;l8,8;l7,7 l0,7;l1,6 l1,6;l2,5 l4,4;l3,3 l2,5;l3,4 l5,4;l6,3 l8,6;l7,5",
    ],
    reply: spiritDetour846,
    forced: false,
  },
  {
    source: "paired start 846 after 108 plies",
    fen: "4 3 b 0 0 3 0 0 24 n05d1xn01e0xn01xxmn01/n11/n03xxmn03Y0xn03/n11/n04a0xn02xxmn03/n03S0xn07/n06A0xn04/n11/n02y0xxxMn02xxmn01xxMn02/n11/n01E0xn03D1xn04s0x",
    losses: ["l8,2;l9,2 l10,10;l8,8;l9,8 l9,2;l9,1 l0,9;l0,10"],
    reply: spiritDetour846,
    forced: false,
  },
  {
    source: "paired start 846 after 109 plies",
    fen: "4 3 b 0 0 4 0 0 24 n05d1xn01e0xn01xxmn01/n11/n03xxmn03Y0xn03/n11/n04a0xn02xxmn03/n03S0xn07/n06A0xn04/n11/n03xxMn02xxmn01xxMn02/n01y0xn09/n01E0xn03D1xn04s0x",
    losses: ["l10,10;l8,8;l9,8 l4,4;l3,5 l0,9;l0,10"],
    reply: spiritDetour846,
    forced: false,
  },
  {
    source: "paired start 846 after 110 plies",
    fen: "4 3 b 1 0 4 0 0 24 n05d1xn01e0xn01xxmn01/n11/n03xxmn03Y0xn03/n11/n04a0xn02xxmn03/n03S0xn07/n06A0xn04/n09xxMn01/n03xxMn02xxmn04/n01y0xn09/n01E0xn03D1xn04s0x",
    losses: ["l0,7;l1,6 l0,9;l0,10", "l4,4;l5,4 l0,9;l0,10"],
    reply: spiritDetour846,
    forced: false,
  },
  {
    source: "paired start 385 after 31 plies",
    fen: "3 0 b 0 0 3 0 0 10 n11/n02xxmy0xn07/n09xxmn01/n02d0Mn01xxmn01xxmn04/n05xxmn05/s0xn09e0x/n03a0xn07/n04D0Mn02xxMn03/n02E0xn01A0xS0xn02xxMn02/n11/n07Y0xn03",
    losses: ["l5,0;l4,1 l6,3;l5,3 l4,1;l5,3;l4,2 l2,9;l1,10"],
    reply: "l8,5;l7,5 l7,5;l6,5 l6,5;l5,6 l5,6;l4,7 l4,7;l3,8 l3,8;l1,10;l0,10",
    forced: false,
  },
  {
    source: "paired start 393 after 31 plies",
    fen: "4 3 w 0 0 1 0 0 13 n11/n02y0xn05xxmd0xn01/n02xxmn08/n05s0xa0xn04/n05xxmn01xxmn03/E0xn05S0xA0xn03/n03xxMn07/n11/n03xxMn07/n08Y0xn01e0x/n05D1xn05",
    losses: ["l5,7;l4,8 l4,8;l3,7 l5,6;l6,5 l6,5;l8,3;l9,2 l3,7;l2,8 l6,3;l7,2"],
    reply: "l1,9;l1,8 l1,8;l0,9 l0,9;l0,10 l3,5;l2,4 l2,4;l2,2;l1,1 l1,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 415 after 121 plies",
    fen: "4 3 w 0 0 2 0 0 23 y0xd0Mn05e1xn03/n08xxmn02/n03s0xn02S0xn01a0xn02/n03D0mn07/n01E0xn01A0xn01xxmn01Y0xn03/n11/n11/n04xxMxxMn05/n11/n11/n11",
    losses: ["l2,6;l1,8;l1,7 l3,3;l2,2 l4,3;l3,3 l2,2;l3,2 l7,4;l7,3"],
    reply: "l0,0;l1,1 l2,3;l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 816 after 24 plies",
    fen: "4 2 b 1 0 2 0 1 12 n03y0xn07/n02xxmn04a0xn03/n08d0mn02/n11/n05xxmn05/n11/n01s0xn03xxMA0xn04/n02xxMn01xxMn01S0xn04/n11/n06Y0xn03e0x/n03E0xn01D1xn05",
    losses: ["l6,1;l5,2 l5,2;l7,2;l6,3 l2,8;l1,9 l1,9;l0,10 l4,5;l3,6"],
    reply: "l7,6;l7,4;l8,3 l10,5;l9,4 l9,4;l8,3 l8,3;l8,2 l8,2;l9,1 l9,1;l10,0",
    forced: false,
  },

  {
    source: "paired start 507 after 105 plies",
    fen: "1 2 w 1 0 5 0 0 17 n11/n11/n03xxmn04xxmn02/n05S0xn05/n02xxmn01A0xa0xs0xxxmn03/y0Bn02d0mxxMn06/n05xxMe0xn04/n03E0xn07/n08xxMn02/n02xxMn08/n07Y0xn02D0x",
    losses: ["l9,2;l10,1"],
    reply:
      "l5,3;l6,4 l5,0;l7,3 l4,6;l6,4;l7,3 l7,3;l8,2 l8,2;l9,1 l9,1;l10,1 l10,1;l10,0 l9,1;l10,0",
    forced: true,
  },
  {
    source: "paired start 511 after 66 plies",
    fen: "4 3 b 0 0 2 0 0 16 n11/n11/n01xxmn09/n04a0xs0xxxmn04/n02y0xn04xxmn03/n01E0xn02d0xn05Y0x/n11/n04xxMn01xxMe0xn03/n11/n08xxMn02/D0xn03A0xn01S1xn04",
    losses: ["l3,5;l5,4;l6,3 l4,2;l5,2 l6,3;l7,4 l7,4;l8,4 l2,1;l3,0"],
    reply: "l10,6;l9,6 l9,6;l9,8;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 292 after 98 plies",
    fen: "3 2 b 1 0 5 0 0 16 n10D0x/n02xxmn01y0xn03d0mn02/n07a0xn01xxmn01/n02xxmE0xn07/n05xxmn05/n04xxMn06/n05xxMS0xn04/n02s0xn01A0xY0xxxMn01e0xn02/n11/n11/n11",
    losses: ["l2,9;l3,8"],
    reply: "l0,10;l1,10 l1,10;l2,9 l6,6;l5,6 l5,6;l3,8;l2,9 l2,9;l1,10 l1,10;l0,10",
    forced: true,
  },
  {
    source: "paired start 359 after 64 plies",
    fen: "3 2 w 1 0 5 0 0 15 E0xxxmn05e1xn03/n01d0xn09/xxMxxmn06xxmn02/n04xxmn01xxmn04/n04s0xn01a0xn04/n02y0xn02D0xn05/n04A0xn06/n07xxMn03/n06S0xY0xn03/n11/n11",
    losses: ["l2,0;l1,1"],
    reply: "l5,2;l4,2 l4,2;l3,1 l3,1;l2,2 l2,2;l0,0 l1,1;l0,0 l0,1;l0,0",
    forced: true,
  },
  {
    source: "paired start 598 after 164 plies",
    fen: "4 3 b 0 0 2 0 0 28 n06a0xn02d0xn01/n09e0xn01/n01xxmn03s0xn05/n05xxmn05/n05Y0xn05/n04xxUn03y0xn02/n11/n03A0xS0xn01xxMn04/n02E0xn08/n11/n05D1xn05",
    losses: ["l2,5;l3,4 l3,4;l4,3 l4,3;l2,1;l1,0 l0,9;l1,8 l1,0;l0,0"],
    reply: "l7,4;l7,6;l8,7 l10,5;l9,6 l9,6;l8,7 l8,7;l8,8 l8,8;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 337 after 112 plies",
    fen: "4 3 w 1 0 0 0 0 23 e0xy0xn09/n03s0xn07/n02D0mn04xxmn01xxmn01/n11/n03d0MA0xn06/n03xxMn02Y0xn04/n03a0xn07/n04S0xn01xxMn04/n11/n02E0xn08/n11",
    losses: ["l2,2;l1,1 l4,4;l3,3 l3,3;l2,2 l2,2;l2,1 l9,2;l8,2 l7,6;l8,7"],
    reply: "l1,3;l1,1;l0,2 l4,3;l3,2 l3,2;l2,2 l2,2;l1,1 l0,0;l1,0 l1,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 717 after 110 plies",
    fen: "2 4 w 0 0 4 0 0 19 n10D0x/n04y0xn06/n08d0Un02/n03s0xn03a0xn03/n08e0xn02/n01E0xxxmY0xxxmn06/n06S0xn04/n03xxMn01A0xxxMn04/n03xxMn04xxMn02/n11/n11",
    losses: ["l6,6;l8,8;l9,9 l0,10;l1,9 l7,3;l7,2"],
    reply: "l2,8;l1,8 l1,8;l0,9 l0,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 725 after 125 plies",
    fen: "4 4 b 0 0 4 0 0 20 n03y0xn07/n11/n11/n02s0xn04xxmn03/n03A0xn04a0xn02/n02Y0xxxmxxmn02E0xn03/n11/n05S0xn02xxMn02/n02xxMn08/n01e0xn09/n05D1xn04d0x",
    losses: ["l0,3;l1,2 l3,2;l1,2;l2,3 l3,7;l2,8"],
    reply: "l10,5;l9,4 l7,5;l9,4;l8,3 l8,3;l8,2 l8,2;l8,1 l8,1;l9,0 l9,0;l10,0",
    forced: false,
  },
  {
    source: "paired start 619 after 157 plies",
    fen: "4 4 b 0 0 3 0 0 26 E0xd0mn05e1xn03/n11/n02a0xn06Y0xn01/n11/n11/n11/n03s0xn01D0MA0xn04/n04xxMn06/n05S0xn05/n11/y0xn01xxMn08",
    losses: ["l2,2;l1,1 l6,3;l8,5;l7,6 l1,1;l0,2"],
    reply: "l6,5;l5,6 l7,6;l5,6;l4,6 l4,6;l3,7 l3,7;l2,8 l2,8;l1,9 l1,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 310 after 146 plies",
    fen: "3 2 b 1 0 3 0 0 24 n06a1xn04/n08xxmn02/n06Y0xd0xxxmn02/n11/n05xxmn05/n06xxMn04/n01e0xs0xn03E0xn04/n03A0xS0xn06/n01D0MxxUn08/n11/y0xn10",
    losses: ["l10,0;l9,0 l9,0;l10,0 l2,8;l1,9"],
    reply: "l8,1;l8,2 l7,4;l8,3 l8,3;l9,2 l9,2;l10,0;l9,0 l8,2;l9,1 l9,1;l10,0",
    forced: false,
  },
  {
    source: "paired start 623 after 144 plies",
    fen: "3 2 w 0 0 4 0 0 23 n01xxmn09/n03y0xn07/n08xxmn02/n02s0xa0xn07/n03d0xY0xxxmn05/n05xxUn05/n04A0xD0xe0xn04/n11/xxME0xn02S0xxxMn05/n11/n11",
    losses: ["l4,4;l6,6 l6,5;l5,5 l8,5;l7,6"],
    reply:
      "l4,3;l5,2 l3,2;l5,2;l6,1 l6,1;l7,0 l7,0;l8,0 l8,0;l9,0 l9,0;l10,0 l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 502 after 157 plies",
    fen: "2 4 w 0 0 4 0 0 31 S0xn10/n04s0xn06/n11/n11/n08E0xn02/n03a0xn07/n03y0xn07/n03A0xn02xxMn04/n01D0mn09/d0MxxMn07xxMn01/e0xxxMn05Y0xn03",
    losses: ["l7,3;l8,2 l9,9;l10,10"],
    reply: "l9,0;l8,0 l8,0;l9,1 l10,0;l9,0 l9,1;l10,0",
    forced: false,
  },
  {
    source: "paired start 852 after 76 plies",
    fen: "3 2 b 0 0 5 0 0 14 n06a1xn03d0x/n02y0xn08/n03xxmn03xxmn03/n03xxmn03E0xn03/n03s0xn07/n02A0xn04e0xn03/n03D0Mn01xxMn05/n04xxMn06/n11/n08xxMn02/n06S1xY0xn03",
    losses: ["l4,3;l2,3;l2,2 l2,7;l1,8"],
    reply:
      "l6,3;l7,2 l7,2;l8,1 l8,1;l9,0 l9,0;l10,0 l10,6;l9,6 l9,6;l9,8;l10,9 l10,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 878 after 49 plies",
    fen: "3 2 b 1 0 4 0 0 14 n11/n06e0xn04/n01xxmn09/n02E0xd0mn01xxmn05/n03xxma0xs0xS0xn04/y0xn02D0MA0xn05Y0x/n02xxMxxMn07/n11/n08xxMn02/n11/n11 2",
    losses: ["l1,6;l2,5 l2,1;l1,0"],
    reply: "l5,3;l4,3 l4,3;l3,4 l4,6;l3,4;l2,3 l2,3;l1,2 l1,2;l0,1 l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 240 after 54 plies",
    fen: "2 2 w 0 0 5 0 1 11 n07e0xn01xxmd0x/n02xxmn08/n07xxmY0xn02/n11/n03xxms0xa0xn05/n01y0xn09/n03S0xn01xxMA0xn04/n04xxMn06/n01xxMn05xxMxxMn02/n02E0xn08/n10D0x",
    losses: ["l2,8;l0,10 l8,7;l9,8"],
    reply: "l4,4;l5,3 l5,3;l6,2 l6,2;l8,1;l9,0 l6,2;l7,1 l7,1;l9,0;l10,0 l0,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 339 after 69 plies",
    fen: "3 1 b 1 0 4 0 0 16 n06a0xn04/n02xxmn03e0xn04/n11/n03d0ms0xn06/n04E0xxxmn05/n11/n05xxMD0Un02Y0xn01/n04xxMn02xxMn03/n02xxMn08/n09y0xn01/n04A2xn01S1xn04",
    losses: ["l3,4;l4,3 l4,5;l3,4"],
    reply: "l6,6;l6,7 l6,7;l7,8 l7,8;l8,9 l8,9;l9,10 l9,10;l10,10",
    forced: false,
  },
  {
    source: "paired start 325 after 189 plies",
    fen: "4 2 b 1 0 4 0 0 30 n02xxmn02d0xn05/n05a0xn05/n08xxmn02/n11/n11/n06E0xn04/n04S0xn06/n05y0xn01A0xn03/n07s0xn03/n08xxMxxmD0M/n07Y1xxxMn01e0x",
    losses: ["l1,5;l0,6 l9,9;l8,8"],
    reply:
      "l9,10;l9,9 l9,9;l8,8 l8,8;l8,9 l10,7;l9,7 l9,7;l8,8 l8,8;l10,10 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 740 after 13 plies",
    fen: "3 2 b 1 0 5 0 1 8 n03y0xn02a0xn04/n02xxmn03e0xn04/n01xxmn02s0xn06/n06xxmn04/n05xxmn05/n06xxmD0xn02xxQ/n03d0xn01xxMn05/n04xxMn06/n01E0xn06xxMn02/n06S0xn04/n04A0xn02Y0xn03",
    losses: ["l2,4;l1,2;l1,1 l1,1;l0,0"],
    reply: "l5,7;l5,6 l5,6;l6,7 l6,7;l7,8 l9,6;l7,8;l8,9 l8,9;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 425 after 85 plies",
    fen: "3 2 w 1 0 5 0 0 17 n03y0xs1xn06/n03d0xn07/xxMn01xxma0xn07/n08xxmn02/n03E0xn01xxmn05/n04e0xn01Y0xn04/n05xxMn05/n04xxMn01S0xn04/n11/n01D0xn09/n04A1xn04xxMn01",
    losses: ["l10,9;l10,10"],
    reply: "l1,3;l2,2 l2,2;l1,1 l1,1;l2,0 l2,0;l1,0 l1,0;l0,0 l1,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 494 after 105 plies",
    fen: "2 4 w 1 0 5 0 0 19 n03y0xs2xn01a1xn04/n03E0xn07/n02xxmn04xxmn03/n11/n05xxmn05/n11/n06xxUn04/n04xxMe0xA0xn04/n06S0xn02Y0xn01/n09D0Mn01/n10d0x",
    losses: ["l7,4;l7,3"],
    reply: "l7,5;l8,5 l8,5;l9,6 l9,6;l9,7 l9,7;l9,9;l8,10 l10,10;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 531 after 70 plies",
    fen: "3 0 b 1 0 5 0 0 16 n02xxmn08/n07xxmn03/n01xxmn01d0xn07/n11/s0xn01y0xe0xa0xxxmn01xxmn03/E0xn03D0Mn06/xxMn10/n03S0xn02xxMn04/n04Y0xn06/n11/n02xxMn01A2xn06",
    losses: ["l4,5;l3,4"],
    reply: "l7,3;l5,4;l4,5 l4,5;l3,4 l3,4;l3,3 l3,3;l2,2 l2,2;l1,1 l1,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 685 after 112 plies",
    fen: "3 4 w 1 0 5 0 0 19 n03y1xn03e0xn02d0x/n04s0xn02xxmD0mn02/n05xxmxxMn04/n11/n04Y0xa0xn05/n07S0xn03/n05xxMA0xn04/n09xxMn01/n11/n11/n03E0xn07",
    losses: ["l7,9;l8,8"],
    reply: "l0,10;l0,9 l0,9;l0,8 l1,4;l1,5 l1,5;l1,7;l0,8 l0,8;l1,9 l1,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 51 after 140 plies",
    fen: "2 4 b 1 0 5 0 0 24 E0xxxmD0mn06d0xn01/n03s0xn07/n06xxmn04/n07a0xn03/n11/n11/n04A0xn06/n04xxMS0xxxMn04/n01xxMn09/n06Y0xn01y0xn02/e0xn10",
    losses: ["l2,6;l1,7"],
    reply: "l0,0;l1,0 l0,2;l1,1 l1,1;l0,0 l0,0;l0,1 l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 193 after 69 plies",
    fen: "1 0 b 1 0 5 1 0 12 n02xxmn04e0xn03/n02xxmn08/n01D0xn01s0xn07/n07xxmn03/n05xxmd0Uxxmn03/n06a0xn01S0xn02/n03xxMy0xxxMn01xxMn03/n11/n11/n08xxMn02/n03E0xA2xn02Y0xn03",
    losses: ["l0,2;l0,1"],
    reply: "l5,8;l4,6;l4,5 l2,1;l1,2 l1,2;l1,1 l1,1;l0,0 l0,0;l0,1 l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 222 after 113 plies",
    fen: "4 2 b 1 0 5 0 0 20 n10D0x/n09d0mn01/n02xxmn08/n04s0xa0xxxmn04/n02y0xn08/n02E0xn08/n05xxMY0xn01e0xn02/n11/n03xxMn07/n08xxMn02/n04A1xn01S2xn04",
    losses: ["l3,6;l2,6"],
    reply: "l6,6;l5,6 l5,6;l4,6 l4,6;l3,7 l3,7;l1,9 l0,10;l1,9 l1,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 323 after 210 plies",
    fen: "4 3 w 1 0 5 0 0 33 n11/n03xxms0xa0xn05/n09xxmn01/n11/xxMn02y0xn01E0xn05/n01Y0xn02xxMn01e0xn04/n07S0xn03/n11/n10d0x/n09D0xn01/n04A1xn03xxMn02",
    losses: ["l10,8;l9,9"],
    reply: "l5,6;l5,7 l5,7;l6,8 l6,8;l7,9 l7,9;l9,9;l8,9 l8,10;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 484 after 62 plies",
    fen: "1 3 w 1 0 4 0 0 15 d0xn10/D0mxxmn03s0xn05/n03y0xn07/n02xxmn08/n07xxmn03/n03Y0xa0xn03e0xn02/n03xxMn01xxMn05/n11/n02xxMn02S0xn02xxMn02/n11/n03E0xA1xn06",
    losses: ["l5,3;l6,2 l8,8;l9,9"],
    reply: "l5,8;l6,8 l1,5;l0,4 l0,4;l1,3 l1,3;l1,2 l0,0;l0,1 l1,2;l1,0;l0,0 l1,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 552 after 75 plies",
    fen: "2 4 b 0 0 4 0 0 18 E0xn03s1xn03xxmn02/n01xxmn06xxmn02/n01D0mn09/n04xxmn02Y0xn03/n06y0xn04/n06a0xn04/n02e0xxxMn07/n05S0xn01xxMn03/n11/n11/n04A1xn05d0x",
    losses: ["l10,10;l9,9 l3,4;l3,3"],
    reply: "l0,0;l0,1 l2,1;l1,0 l1,0;l0,0 l0,0;l1,1 l1,1;l0,0",
    forced: false,
  },
  {
    source: "game 102 after 87 plies",
    fen: "1 4 w 1 0 3 1 0 13 y0xn04d1xn05/n11/n03xxma0xn03Y0xn02/n03s0xn02xxmn04/n04D0mn06/n10e0x/n03A0xS0xn06/n04xxMn02xxMn03/n03xxMn07/n08xxMn02/n03E0xn07",
    losses: ["l6,3;l5,3 l2,8;l2,7 l6,4;l8,3;l9,2 l7,7;l8,8"],
    reply: "l0,5;l1,4 l3,3;l1,4;l2,3 l2,3;l1,2 l1,2;l0,1 l0,0;l1,0 l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 1037 after 68 plies",
    fen: "3 2 b 1 0 3 0 0 16 n04s1xn02e0xn02d0x/n02xxmn04Y0xn01a0xn01/n01xxmn02y0xn06/n06D0mn02S0xn01/n05xxmn05/n06xxMn04/n03xxMn01xxMn05/n11/n11/n02xxMn08/n03E0xA2xn06",
    losses: ["l0,7;l1,6 l2,4;l3,5 l1,2;l0,1"],
    reply: "l3,9;l2,8 l2,8;l0,10;l1,10 l3,6;l2,7 l2,7;l1,8 l1,8;l0,9 l0,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 1037 after 69 plies",
    fen: "3 2 b 1 0 4 0 0 16 n04s1xn02e0xn02d0x/n02xxmy0xn03Y0xn01a0xn01/n01xxmn09/n06D0mn02S0xn01/n05xxmn05/n06xxMn04/n03xxMn01xxMn05/n11/n11/n02xxMn08/n03E0xA2xn06",
    losses: ["l1,3;l0,3 l1,2;l0,1"],
    reply: "l3,9;l2,8 l2,8;l0,10;l1,10 l3,6;l2,7 l2,7;l1,8 l1,8;l0,9 l0,9;l0,10",
    forced: true,
  },
  {
    source: "paired start 1024 after 79 plies",
    fen: "3 3 b 0 0 2 0 0 18 n03y0xs1xn06/n02S0xn08/n08xxmn02/n03xxmn07/n02E0xn02d0xa0xn04/n11/n04xxMA0xD0mn04/n02xxMn03xxMe0xxxMn02/n05Y0xn05/n11/n11",
    losses: ["l4,5;l5,6 l5,6;l6,7 l6,7;l7,6 l3,3;l2,2"],
    reply: "l8,5;l9,5 l9,5;l7,7 l6,6;l7,7 l7,7;l8,8 l8,8;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 1220 after 74 plies",
    fen: paired1220,
    losses: ["l3,3;l2,2 l2,2;l3,3 l4,5;l5,4 l9,2;l10,1"],
    reply: "l5,1;l6,0 l6,0;l7,0 l7,0;l8,0 l8,0;l10,1;l10,0",
    forced: false,
  },
  {
    source: "paired start 1220 after rotation and color exchange",
    fen: rotated1220,
    losses: ["l1,7;l2,8 l2,8;l3,7 l3,7;l4,7 l2,2;l1,1"],
    reply: "l6,10;l5,10 l5,10;l4,9 l4,9;l3,9 l5,9;l3,9;l2,9 l2,9;l1,10 l1,10;l0,10",
    forced: false,
  },
  {
    source: "paired start 1485 after 52 plies",
    fen: "4 1 b 0 0 1 0 0 12 n11/n04s0xn06/n09xxmn01/n02xxmn04xxmn03/n04a0xxxmn05/y0xn02E0xd0Mn06/n03xxMn07/n05S0xn05/n03xxMn01A0xn05/n10e0x/n05D1xn03Y0xn01",
    losses: ["l1,4;l2,5 l2,5;l3,6 l5,4;l4,3 l3,6;l4,7 l4,7;l2,9;l1,9 l4,5;l3,4"],
    reply: "l7,5;l6,6 l6,6;l5,7 l5,7;l4,8 l4,8;l3,8 l3,8;l1,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 1438 after 129 plies",
    fen: "4 1 b 0 0 2 0 0 22 n11/n11/xxUn01E0xn04xxmxxmn02/n11/n03d0xa0xn01xxmn04/n11/n01y0xxxMn01xxMn01e0xn04/n07s0xn03/n06A0xn01S0xn02/n07Y0xxxMn02/n05D0xn05",
    losses: ["l7,7;l9,8;l8,7 l7,7;l7,6 l7,6;l8,5 l8,5;l9,6 l2,7;l1,8"],
    reply: "l8,8;l9,6;l8,5 l10,5;l9,6 l9,6;l8,7 l8,7;l9,8 l9,8;l10,9 l10,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 1438 after rotation and color exchange",
    fen: "1 4 w 0 0 2 0 0 23 n05d0xn05/n02xxmy0xn07/n02s0xn01a0xn06/n03S0xn07/n04E0xn01xxmn01xxmY0xn01/n11/n04xxMn01A0xD0xn03/n11/n02xxMxxMn04e0xn01xxU/n11/n11",
    losses: ["l3,3;l1,2;l2,3 l3,3;l3,4 l3,4;l2,5 l2,5;l1,4 l8,3;l9,2"],
    reply: "l2,2;l1,4;l2,5 l0,5;l1,4 l1,4;l2,3 l2,3;l1,2 l1,2;l0,1 l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 1039 after 93 plies",
    fen: "4 0 b 0 0 0 0 0 18 n09xxme0x/n02xxmn08/n01xxmn06xxmn02/n05S0xn01xxMn03/n02d0Un01a0xn01s0xn04/n01E0xy0xY0xxxMn01A0xn04/n11/n11/n09xxMn01/n11/D0xn10",
    losses: [
      "l4,2;l3,3 l3,3;l2,2 l4,6;l4,4;l4,5 l2,2;l1,1 l1,1;l0,0 l0,10;l1,9 l0,9;l0,10",
    ],
    reply: "l3,5;l3,6 l3,6;l4,7 l4,7;l5,7 l5,7;l6,7 l6,7;l8,9;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 1048 after 58 plies",
    fen: "3 2 b 1 0 2 0 0 12 n07e0xn03/n11/n02y0xd0xn03xxmxxmn02/n03s0xn04a0xn02/n01xxmn02A0xn01D0mn04/xxQn09xxQ/n03xxMn01xxMn05/n07xxMn03/n01E0xxxMn08/n06S0xY0xn03/n11",
    losses: ["l0,7;l1,8 l1,8;l1,9 l1,9;l0,10 l2,8;l1,9"],
    reply: "l4,6;l5,6 l5,6;l6,7 l6,7;l7,8 l7,8;l8,8 l9,6;l8,8;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "game 548 after 115 plies",
    fen: game548,
    losses: ["l8,9;l7,8 l7,8;l6,7 l6,7;l5,6 l8,7;l9,8"],
    reply: "l1,4;l1,5 l1,5;l3,7;l2,8 l0,10;l1,9 l1,9;l2,8 l2,8;l1,9 l1,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 1057 after 29 plies",
    fen: "1 2 w 0 0 0 0 0 11 n01xxmn01y0xn07/n06e0xn01xxmn02/n11/n06xxmn04/n03xxmn01xxmn05/n02s0xA0xD0Mn01a0xn02S0xn01/n05d0xn05/n02xxMn01xxMn06/n09xxMn01/n11/n03E0xn03Y0xn03",
    losses: ["l5,4;l4,3 l4,3;l3,2 l3,2;l2,1 l2,1;l1,1 l1,1;l0,0 l7,2;l8,1"],
    reply: "l6,5;l7,4 l7,4;l7,3 l7,3;l8,2 l8,2;l9,1 l9,1;l10,0 l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 1018 after 56 plies",
    fen: "3 3 b 0 0 0 1 0 12 d0xn09e0x/n02y0xn05xxmn02/n03xxmn07/n05s0xxxmn04/n04a0xn05Y0x/xxQn03A0xn06/n05xxMn01xxMn03/n11/n03xxMS0xn06/n02xxME0xn07/n05D1xn05",
    losses: [
      "l3,5;l2,3;l2,2 l0,0;l1,1 l1,1;l2,2 l2,2;l1,1 l1,1;l0,0 l0,0;l1,1 l1,8;l0,9",
    ],
    reply:
      "l10,5;l9,4 l9,4;l8,3 l8,3;l8,2 l8,2;l9,1 l9,1;l10,0 l8,4;l9,2;l9,1 l9,1;l10,0",
    forced: false,
  },
  {
    source: "paired start 1061 after 86 plies",
    fen: "3 1 b 0 0 0 0 0 18 E0xn04d1xa0xn04/n11/n02xxmn02xxmn02xxmn02/n05xxmn05/n06e0xn04/n03y0xn07/n01s0xn03xxMn05/n04xxMn03Y0xn02/n05A0xn05/n02xxMn06xxMn01/D0xn05S1xn04",
    losses: [
      "l6,1;l7,0 l7,0;l9,2;l8,3 l5,3;l6,2 l0,6;l1,5 l6,2;l7,3 l7,0;l8,1 l2,2;l1,1",
    ],
    reply:
      "l10,6;l9,5 l9,5;l8,3;l8,2 l10,0;l9,1 l9,1;l8,2 l8,2;l9,1 l9,1;l10,0 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 1079 after 72 plies",
    fen: "3 3 w 0 0 0 0 0 17 n11/n01d0xxxmn05xxmn02/y0xn07xxmn02/n06s0xe0xn03/n04a0xn06/n03S0xn07/n05xxMn05/n11/n08xxMn02/n02xxME0xn04xxMn02/n04A0xD1xn01Y0xn03",
    losses: [
      "l5,3;l6,2 l6,2;l7,1 l9,3;l8,3 l10,7;l9,6 l7,1;l9,2;l9,1 l8,3;l7,3 l9,1;l10,0",
    ],
    reply: "l1,1;l1,2 l1,2;l0,1 l0,1;l0,0 l3,6;l1,8;l0,9 l0,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 1073 after 83 plies",
    fen: paired1073,
    losses: ["l4,6;l5,6 l10,0;l9,1 l10,1;l10,0"],
    reply:
      "l3,5;l2,6 l3,4;l2,6;l3,7 l3,7;l3,8 l3,8;l2,9 l2,9;l1,9 l1,9;l0,10 l1,0;l0,0",
    forced: true,
  },
  {
    source: "game 467 after 94 plies",
    fen: "4 4 b 1 0 3 0 0 14 n11/n11/n02d0xn08/n05a0xxxmn04/n03xxmn03xxmn03/n03y0xS0xn04e0xn01/n07s0xn03/n04xxMn06/n07xxMn03/n06A0xn04/E0xn06Y2xn02D0x",
    losses: ["l2,2;l3,3 l3,3;l4,3 l4,7;l3,7"],
    reply: "l10,10;l9,9 l9,9;l8,8 l5,4;l6,5 l6,5;l8,7;l8,8 l8,8;l9,9 l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 1404 after 149 plies",
    fen: "4 3 b 1 0 2 0 0 30 E0xxxmn02s0xn06/n11/n05y0xn02xxmn02/n11/n11/n11/n06a0xn04/n11/n08d0Mn02/n08e0xxxUn01/n04A0xD0xn01Y2xn02S0x",
    losses: ["l0,4;l1,5 l2,5;l3,4 l8,8;l9,9 l2,8;l1,8"],
    reply: "l10,10;l9,10 l9,10;l8,9 l8,9;l7,8 l7,8;l9,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 1520 after 68 plies",
    fen: "4 1 b 1 0 2 0 0 16 n09xxmn01/n11/n01xxmn09/n06xxmn04/n04y0xxxme0xn04/n04xxMn01a0xn04/n02D0Mn08/s0xn10/n06S0xn01d0Mn02/n03E0xn07/n04A1xn02Y0xn03",
    losses: ["l5,6;l6,5 l8,8;l7,7 l6,5;l7,6 l0,9;l0,10"],
    reply: "l6,2;l7,1 l7,1;l8,0 l8,0;l9,0 l9,0;l10,0",
    forced: false,
  },
  {
    source: "paired start 1057 after rotation and color exchange",
    fen: "2 1 b 0 0 0 0 0 12 n03y0xn03e0xn03/n11/n01xxmn09/n06xxmn01xxmn02/n05D0xn05/n01s0xn02A0xn01d0ma0xS0xn02/n05xxMn01xxMn03/n04xxMn06/n11/n02xxMn01E0xn06/n07Y0xn01xxMn01",
    losses: ["l5,6;l6,7 l6,7;l7,8 l7,8;l8,9 l8,9;l9,9 l9,9;l10,10 l3,8;l2,9"],
    reply: "l4,5;l3,6 l3,6;l3,7 l3,7;l2,8 l2,8;l1,9 l1,9;l0,10 l10,9;l10,10",
    forced: false,
  },
  {
    source: "paired start 1063 after 46 plies",
    fen: paired1063,
    losses: [
      "l6,5;l6,6 l6,6;l8,8;l9,9 l10,4;l9,4 l9,9;l9,8",
      "l6,5;l6,6 l6,6;l7,5 l7,5;l6,3;l7,2 l8,8;l9,9",
    ],
    reply: "l1,9;l2,9 l2,9;l1,9 l1,9;l0,10 l0,4;l1,4 l1,4;l1,2;l0,1 l0,1;l0,0",
    forced: false,
  },
  {
    source: "paired start 1481 after 40 plies",
    fen: "3 3 w 0 0 4 0 0 13 n11/n02y0xn05D0mn02/n03d0mn03xxmn03/n05s0xn05/n04a0xxxmn05/xxQn09Y0x/n05xxMn05/n04xxMn06/n04A0xn01S0xn04/n01E0xn06xxMn02/n10e0x",
    losses: ["l8,6;l8,4;l7,3 l1,8;l1,9 l9,8;l10,9"],
    reply: "l3,5;l2,6 l2,6;l1,7 l1,7;l1,9;l0,10 l2,3;l2,2 l2,2;l1,1 l1,1;l0,0",
    forced: false,
  },
  {
    source: "game 200 after 74 plies",
    fen: "2 4 w 1 0 3 0 0 11 n03y0xs1xn01a0xn03d0x/n07xxmn03/n11/n04E0xn06/n03xxmn03xxmn03/n11/n07S0xn03/n03xxMn07/n09Y0xn01/n02xxMn06e0xn01/n04A0xD1xn03xxMn01",
    losses: ["l3,4;l3,5 l3,5;l2,6 l10,9;l10,10"],
    reply: "l0,4;l1,5 l1,5;l1,7;l0,8 l0,10;l0,9 l0,9;l0,8 l0,8;l0,9 l0,9;l0,10",
    forced: false,
  },
  {
    source: "game 691 after 70 plies",
    fen: game691,
    losses: ["l9,6;l7,4;l8,3 l10,0;l9,1 l8,7;l9,7"],
    reply: "l0,10;l1,9 l2,6;l3,8;l2,9 l1,9;l2,9 l2,9;l1,10 l1,10;l0,10",
    forced: true,
  },
  {
    source: "paired start 1043 after 103 plies",
    fen: "2 3 w 1 0 3 0 0 17 n08e0xn02/n02xxmn08/n08xxmn02/n05s0xn05/n05xxmn01xxmn03/E0xn01y0xn01xxMn05xxQ/n11/n03a0xn07/n02D0xn05xxMn02/n03A0xd0MS0xn02xxMn02/n07Y0xn03",
    losses: ["l9,3;l8,3 l8,2;l9,3 l9,8;l8,9", "l9,3;l8,3 l8,2;l9,3 l5,4;l4,3"],
    reply: "l5,2;l6,1 l6,1;l8,3 l9,4;l8,3 l8,3;l8,2 l8,2;l9,1 l9,1;l10,0",
    forced: true,
  },
  {
    source: "paired start 1036 after 167 plies",
    fen: "1 2 b 1 0 3 0 0 26 n11/n08xxmn02/n08xxmxxmn01/n03s0xn02d0xn01D0Un02/n05a0xn05/n09Y0xn01/y0xn10/E0xn01xxMn08/n02xxMn02S0xn02xxMn02/n08xxMn02/n02e0xn01A1xn06",
    losses: ["l3,6;l4,6 l6,0;l5,0 l1,8;l0,9", "l3,6;l4,6 l4,5;l5,6 l1,8;l0,9"],
    reply: "l3,8;l2,8 l2,8;l1,9 l1,9;l0,10 l0,10;l0,9 l0,9;l0,10",
    forced: false,
  },
  {
    source: "paired start 1521 after 33 plies",
    fen: "0 3 w 0 0 4 0 0 7 n03y0xn02a0xe0xn01D0md0x/n09xxmn01/n11/n04xxmn06/n03xxmxxUn06/n06A0xn03xxQ/n05xxMn01xxMn03/n01s0xn04xxMn04/n04S0xn06/n02xxMn08/n03E0xn03Y0xn03",
    losses: ["l8,4;l7,6;l7,7 l10,3;l10,2 l9,2;l9,3"],
    reply: "l0,10;l1,9 l1,9;l0,10 l0,7;l1,8 l1,8;l2,9 l2,9;l0,9;l1,8 l0,9;l0,10",
    forced: false,
  },
  {
    source: "game 665 after 148 plies",
    fen: game665,
    losses: ["l5,3;l6,3 l0,10;l1,9 l2,2;l1,2"],
    reply: "l9,5;l8,6 l8,6;l8,7 l8,7;l8,8 l8,8;l9,9 l9,9;l10,10",
    forced: true,
  },
  {
    source: "paired start 1017 after 54 plies",
    fen: "4 3 b 1 0 3 0 0 16 n11/n05e0xn02d0mn02/n11/n04xxmn06/n02E0xn02xxma0xn04/n11/n03xxMn02s0xn04/n03A0xxxMn03y0xn02/n11/n08xxMn02/n05D1xS2xY0xn03",
    losses: ["l1,8;l0,9 l0,9;l0,10 l4,5;l3,6"],
    reply: "l10,5;l9,6 l9,6;l8,7 l8,7;l9,8 l9,8;l9,9 l9,9;l10,10",
    forced: true,
  },
  {
    source: "game 156 after 116 plies",
    fen: "2 4 w 0 0 4 0 0 17 e0xD0xn09/n01S0xn02s0xn06/n02y0xa0xn07/E0xn01d0mn03xxmn04/n07xxmn03/n11/n07xxMn03/n06xxMn01Y0xn02/n04xxMn06/xxMn10/n04A1xn06",
    losses: ["l1,1;l3,2;l4,2 l3,0;l2,0 l9,0;l10,0"],
    reply: "l2,3;l3,2 l4,2;l3,1 l0,0;l2,0 l3,1;l2,1 l2,1;l1,0 l1,0;l0,0",
    forced: false,
  },
  {
    source: "paired start 1036 after 95 plies",
    fen: "4 2 b 0 0 4 0 0 16 n11/n11/n02y0xn02s0xn01e0xxxmn02/n03a0xn07/n05xxmn05/n02E0xxxmn02Y0xn03xxQ/n04d0MA0xS0xn04/n04xxMn01xxMn04/n11/n11/n05D1xn05",
    losses: ["l3,3;l4,3 l2,5;l4,3;l5,4 l2,8;l1,8"],
    reply: "l6,6;l7,4;l8,3 l10,5;l9,4 l9,4;l8,3 l8,3;l8,2 l8,2;l9,1 l9,1;l10,0",
    forced: true,
  },
  {
    source: "paired start 1470 after 37 plies",
    fen: "3 3 w 0 0 0 0 0 11 n11/n04s0xn06/n08e0xn02/n11/n05xxmn01xxmn03/y0xn02a0xn07/n03d0Mn01xxMn03Y0xn01/n04xxMA0xS0xn04/n02E0xn04xxMn03/n11/n01D0xn09",
    losses: [
      "l7,6;l7,4;l8,3 l10,1;l9,2 l9,2;l8,3 l8,3;l9,2 l9,2;l10,1 l10,1;l10,0 l8,7;l8,8",
    ],
    reply: "l6,3;l5,4 l5,4;l4,4 l4,4;l3,3 l3,3;l2,2 l1,4;l2,2;l1,1 l1,1;l0,0",
    forced: false,
  },
];

const spiritReply910 =
  "l1,4;l2,5 l2,5;l3,6 l3,6;l4,7 l4,7;l5,7 l5,7;l7,9;l8,8 l5,7;l6,6 l6,6;l8,8;l9,9 l9,9;l10,10";

const losingTurns = [
  {
    source: "Pro defense at start 971 before the final mana move, blocking the pickup",
    mode: "pro",
    fen: "3 0 b 1 0 5 1 0 14 n01xxmn09/n03xxmn05D0xn01/n04s0xn06/n07y0xn03/n04e0xxxmn01xxmn03/n06a0xd0Un03/n03xxMn01xxMn05/n06S0xn04/n05xxMn01Y0xn03/n03A0xn07/n03E1xn05xxMn01",
    loss: "l1,3;l0,2",
    reply:
      "l7,6;l6,7 l1,9;l2,8 l6,7;l4,7;l3,8 l6,7;l5,8 l5,8;l3,8;l2,8 l2,8;l1,9 l1,9;l0,10",
  },
  {
    source: "fast defense at start 201 after 79 plies, checking a three-push reply",
    mode: "fast",
    fen: "2 2 b 1 0 5 2 0 12 d0xn08xxmn01/n03s0xn07/n05xxmn02xxmn02/n11/n04a0xn01xxme0xn03/n07xxmn03/n11/n03xxMn07/n03E0xS0xn01xxMn04/n01y0xxxMn08/D0xxxMn02A1xn02Y0xn03 11",
    loss: "l4,6;l5,6",
    reply:
      "l8,4;l7,5 l7,5;l5,7;l4,6 l7,5;l6,6 l6,6;l5,7 l5,7;l4,8 l4,8;l2,8;l1,9 l4,8;l3,7 l3,7;l1,9;l0,10 l10,1;l10,0",
  },
  {
    source: "fast defense at start 29 after 90 plies, keeping the Drainer in range",
    mode: "fast",
    fen: "3 2 b 0 0 0 0 0 14 n03y0xn07/n11/n02xxmn01a0xn03xxmn02/n03xxmd0xn06/n05xxmn05/n04e0xn06/s0xn02D0MA0xS0xn05/n01xxMn03xxMY0xn04/n08xxMn02/n11/n03E0xn07 1",
    loss: "l0,3;l1,2 l3,4;l4,4 l6,0;l7,0 l1,2;l1,1 l4,4;l5,5 l2,2;l1,2",
    reply:
      "l6,3;l7,2 l7,2;l8,1 l8,1;l9,0 l9,0;l10,0 l6,5;l6,6 l6,6;l8,8;l9,9 l9,9;l10,10",
  },
  {
    source:
      "fast defense at start 613 after 38 plies, blocking the Drainer and final point",
    mode: "fast",
    fen: "4 3 w 0 0 1 0 0 13 n01xxmn01y0xn07/n11/n11/n06xxmn04/n07xxmn03/n04xxMn01a0xn03e0x/n03s0xn03d0mn03/n01xxMn01A0xn07/n04S0xn01E0xn04/n11/n05D0xn01Y0xn03",
    loss: "l8,4;l8,3 l10,5;l9,4 l9,4;l9,3 l8,3;l7,1;l8,0 l9,3;l8,2 l8,0;l7,0",
    reply: "l6,7;l7,7 l7,7;l8,8 l8,8;l9,9 l9,9;l10,10 l0,1;l0,0",
  },
  {
    source:
      "fast defense at start 920 after 42 plies, stopping the guarded supermana carrier",
    mode: "fast",
    fen: "1 3 w 0 0 0 0 0 15 n03y0xs1xn02e0xn03/n05Y0xn05/n03xxmn04xxmn02/n04d0Ua0xxxmn04/n02E0xn02xxmn05/n09S0xn01/n03xxMn07/n05D0xA0xn04/n02xxMn05xxMn02/n11/n11",
    loss: "l5,9;l4,8 l4,8;l2,8;l3,7 l4,2;l5,2 l7,5;l6,5 l6,5;l5,5 l7,6;l6,5 l8,2;l7,3",
    reply: "l3,4;l3,3 l3,3;l2,2 l2,2;l1,1 l1,1;l0,0",
  },
  {
    source:
      "fast defense at start 410 after 22 plies, boosting the Mystic to remove the carrier",
    mode: "fast",
    fen: "3 3 b 0 0 0 0 1 12 n01d0xn05e0xn03/n02xxmn08/n11/n06xxmn04/n03s0xa0xxxmn01xxmn03/y0xn09Y0x/n03xxMS0xA0xn05/n11/n09xxMn01/n02E0xn05D0Mn02/n11",
    loss: "l5,0;l4,1 l4,3;l5,4 l4,1;l5,2 l5,4;l3,6;l2,7 l5,2;l4,3 l0,1;l1,1 l4,3;l6,5 l1,2;l0,1",
    reply:
      "l9,8;l8,9 l8,9;l9,9 l9,9;l10,10 l6,4;l7,5 l7,5;l7,6 l7,6;l9,8;l10,9 l10,9;l10,10",
  },
  {
    source:
      "normal defense at start 410 after 22 plies, boosting the Mystic to remove the carrier",
    mode: "normal",
    fen: "3 3 b 0 0 0 0 1 12 n01d0xn05e0xn03/n02xxmn08/n11/n06xxmn04/n03s0xa0xxxmn01xxmn03/y0xn09Y0x/n03xxMS0xA0xn05/n11/n09xxMn01/n02E0xn05D0Mn02/n11",
    loss: "l5,0;l4,1 l4,3;l5,4 l0,1;l1,2 l1,2;l1,1 l1,1;l0,0 l5,4;l3,6;l2,7 l2,7;l1,6",
    reply:
      "l9,8;l8,9 l8,9;l9,9 l9,9;l10,10 l6,4;l7,5 l7,5;l7,6 l7,6;l9,8;l10,9 l10,9;l10,10",
  },
  {
    source: "fast defense at start 463 after 79 plies, blocking the recovering Drainer",
    mode: "fast",
    fen: "1 4 w 0 0 0 0 0 15 n05d1xn05/n08xxmn02/xxmn04y0xn05/n03S0xxxmn06/n05xxmn01xxmn03/n03Y0xn03e0xn02a0x/n03s0xn01xxMn01xxMn03/n04xxMn06/n11/n03A0xn07/n03E0xn01D0xn05",
    loss: "l10,3;l9,4 l9,4;l8,3 l10,5;l9,4 l8,3;l6,3 l6,3;l5,2 l9,4;l8,3 l7,4;l8,3",
    reply: "l0,5;l1,6 l1,6;l1,7 l1,7;l1,8 l1,8;l1,9 l1,9;l0,10",
  },
  {
    source:
      "fast defense at start 625 after 79 plies, displacing the two-point carrier",
    mode: "fast",
    fen: "2 3 w 0 0 0 0 0 17 n07e0xn03/n11/n02xxmn05xxmn02/y0xn03xxmn06/n05xxmn01E0xn03/n11/n03xxMn01S0xn01A0xn01a0xn01/n02xxMn02Y0xn02d0Mn02/n11/n04s0xn03xxMn02/n05D0xn05",
    loss: "l6,5;l7,6 l7,6;l7,8;l7,7 l10,5;l9,6 l4,7;l5,7 l6,7;l7,8 l9,6;l9,7 l9,8;l8,9",
    reply: "l7,7;l8,8 l8,8;l9,9 l9,9;l10,10",
  },
  {
    source:
      "fast defense at start 906 after 83 plies, denying the Spirit a three-point finish",
    mode: "fast",
    fen: "0 2 w 0 0 0 0 2 17 n05d1xn05/n02xxmn07xxm/n04a0xn02xxmn03/n04s0xn06/n02A0xn02xxmn05/n02xxmn02xxUn05/n04S0xxxMY0xxxMn01e0xn01/n11/n05y0xn05/n02xxMn05xxMn02/E0xn04D1xn05",
    loss: "l4,2;l5,3 l5,3;l4,4 l4,4;l5,4 l6,4;l7,4 l7,4;l6,3 l6,3;l5,5;l5,6 l9,8;l10,9",
    reply:
      "l3,4;l4,3 l4,3;l5,3 l5,3;l6,2 l6,2;l7,1 l7,1;l9,2;l10,1 l7,1;l8,0 l8,0;l10,0;l9,1 l8,0;l10,1;l10,0 l1,10;l0,10",
  },
  {
    source:
      "fast defense at start 451 after 22 plies, preventing the Spirit from boosting the Drainer",
    mode: "fast",
    fen: "3 0 b 0 0 0 0 0 12 n03y0xn05xxmn01/n02xxmn08/n01xxmn03s0xn05/n06xxmn04/n06a0xxxmd0xn02/n11/n03D0Mn01xxMn05/n02E0xn01A0xS0xn02xxMn02/n03xxMe0xn03Y0xn02/n11/n11",
    loss: "l4,6;l5,7 l4,8;l5,8 l0,3;l0,2 l2,5;l1,4 l8,4;l9,4 l9,4;l7,4 l0,9;l0,10",
    reply: "l7,5;l6,3;l5,2 l5,2;l4,1 l4,1;l3,0 l3,0;l2,1 l2,1;l1,1 l1,1;l0,0",
  },
  {
    source:
      "fast defense at start 625 after 86 plies, blocking the Drainer beside the pool",
    mode: "fast",
    fen: "3 3 b 0 0 0 0 0 18 n05d1xa0xn04/n08xxmD0xn01/n03xxmy0xn06/n07xxUn03/n05xxmn05/n01E0xn02s0xn06/n02e0xxxMn01Y0xn05/n11/n07xxMn03/n02xxMn04S0xn03/n04A1xn06",
    loss: "l2,4;l2,5 l2,5;l3,6 l5,4;l6,4 l6,4;l7,4 l7,4;l9,2;l9,3 l6,2;l5,3 l1,8;l2,7",
    reply: "l1,9;l1,8 l1,8;l2,7 l2,7;l1,8 l1,8;l1,9 l1,9;l0,10",
  },
  {
    source: "paired start 407 after 57 plies, allowing time to clear a detour",
    mode: "normal",
    fen: "3 2 b 0 0 0 0 0 14 n05d1xn05/n01xxmxxmn08/n08xxmn02/n06xxmn04/n02y0xa0xs0xn06/n04xxMn05e0x/n04A0xn06/n03D0mn07/n03xxMn03S0xxxMn02/n07Y0xn03/E0xn10",
    loss: "l4,3;l5,3 l5,3;l6,3 l6,3;l6,2 l4,4;l6,2;l7,1 l7,1;l8,2 l8,2;l9,1 l1,1;l0,0",
    reply: "l10,0;l9,0 l7,3;l8,2 l8,2;l9,2 l9,2;l10,1 l10,1;l10,0",
  },
  {
    source: "paired start 135 after 111 plies, allowing time to clear a detour",
    mode: "normal",
    fen: "3 3 w 0 0 0 0 0 17 n09D0xn01/n06xxmn04/n11/n04s0xn06/n03y0xd0Uxxmn03S0xn01/n01Y0xn01xxma0xn06/n06e0xn04/n05xxMn05/n07xxMxxMn02/n11/n02E0xn01A0xn06 7",
    loss: "l4,9;l3,8 l0,9;l1,8 l3,8;l1,6;l2,7 l1,8;l2,7 l2,7;l1,8 l1,8;l2,9 l8,8;l7,9",
    reply: "l4,4;l3,3 l3,3;l2,2 l2,2;l1,1 l1,1;l0,0",
  },
  {
    source: "paired start 910 after 74 plies",
    mode: "fast",
    fen: "2 4 w 1 0 2 0 1 13 n11/n04s0xn06/n11/n11/n06a0xn04/y0xn05xxmxxMn01e0xn01/n03xxMA0xxxMn05/n04xxMn01xxmS0xn01xxmn01/n11/n04E0xD0xY0xn04/n10d0x",
    loss: "l9,5;l8,5 l8,5;l7,6 l7,6;l7,5 l5,7;l4,8",
    reply: spiritReply910,
  },
  {
    source: "paired start 910 after 77 plies",
    mode: "fast",
    fen: "2 4 w 1 0 5 0 1 13 n11/n04s0xn06/n11/n11/n06a0xn04/y0xn05xxmxxMn01e0xn01/n03xxMA0xxxMn05/n04xxMD0mn01S0xn01xxmn01/n11/n04E0xn01Y0xn04/n10d0x",
    loss: "l5,7;l4,8",
    reply: spiritReply910,
  },
  {
    source: "paired start 951 after 109 plies",
    mode: "normal",
    fen: "2 1 b 0 0 3 1 0 18 n03y0xn07/n02xxmn04a0xxxmn02/n05Y0xn01d0xn03/n03E0xn07/n05xxme0xxxmn03/n09s0xn01/n11/n04xxMn01A0xn01xxMn02/n02xxMn03S0xn01xxMn02/n11/D0xxxMn09",
    loss: "l5,9;l6,8 l6,8;l8,8;l7,9 l1,7;l2,6 l1,2;l0,1",
    reply:
      "l8,6;l7,7 l7,7;l6,7 l6,7;l5,8 l5,8;l4,9 l4,9;l3,10 l3,10;l1,8;l1,9 l3,10;l1,9;l0,10 l10,1;l10,0",
  },
  {
    source: "game 1133 after 117 plies",
    mode: "fast",
    fen: game1133,
    loss: "l1,4;l2,3 l2,3;l1,1;l0,0 l0,10;l1,9 l1,9;l2,8 l2,8;l1,9 l1,9;l0,10 l4,7;l3,7",
    reply: "l9,4;l9,2;l9,1 l9,1;l10,0",
  },
  {
    source: "paired start 1018 after 78 plies",
    mode: "fast",
    fen: "0 3 w 0 0 0 0 0 15 n05d1xn05/n08xxmn02/n02xxmn08/n06s0xn04/n03xxma0xxxme0xn02Y0xn01/xxQn03A0xn03y0xn02/n03D0Mn01xxMn05/n03xxMn07/n08xxMn02/n01E0xn06xxMn02/n06S1xn04",
    loss: "l5,4;l5,3 l6,3;l5,4 l5,3;l4,2 l4,9;l3,10 l5,4;l4,3 l3,10;l5,8 l7,3;l8,2",
    reply:
      "l0,5;l1,4 l1,4;l1,3 l1,3;l2,2 l2,2;l1,1 l1,1;l0,0 l3,6;l1,8;l0,9 l0,9;l0,10",
  },
  {
    source: "paired start 1049 after 63 plies",
    mode: "fast",
    fen: "4 4 w 0 0 0 0 0 17 n10d0x/n02y0xn08/n02xxmn02s0xn05/n06xxmn04/n06a0xS0xn03/n04E0xn01xxmn04/n11/n03A0xn01e0xn05/n06xxMxxMn03/n06Y0xn04/D0xn10",
    loss: "l4,7;l5,7 l5,7;l6,6 l6,6;l8,7;l9,8 l10,0;l9,1 l9,1;l8,2 l8,2;l7,2 l8,6;l7,7",
    reply: "l2,5;l1,4 l1,4;l2,2;l1,1 l1,1;l0,0",
  },
  {
    source: "paired start 1068 after 36 plies",
    mode: "fast",
    fen: "3 1 b 0 0 0 0 0 12 n03y0xn07/n09D0xn01/n07xxmn03/n02E0xn01s0xn03xxmn02/n03xxma0xxxmn05/n03d0Mn06e0x/n03xxMn01A0xn05/n08xxMn02/n02xxMn04S0xn03/n06Y0xn04/n11",
    loss: "l3,4;l5,3;l6,2 l6,2;l7,1 l7,1;l8,2 l8,2;l9,1 l9,1;l10,0 l10,0;l9,1 l2,7;l3,7",
    reply: "l1,9;l2,8 l2,8;l3,7 l3,7;l2,8 l2,8;l1,9 l1,9;l0,10",
  },
  {
    source: "paired start 1503 after 15 plies",
    mode: "normal",
    fen: "2 4 w 0 0 0 0 0 11 n03y0xn06d0x/n03s0xn07/n02xxmn08/n11/n04a0xn01xxmxxmn03/E0xn09e0x/n03xxMn02D0xxxMn03/n11/n11/n02xxMA0xn02S0xY0xn03/n11",
    loss: "l6,6;l6,7 l6,7;l5,6 l5,6;l4,6 l9,6;l8,5 l8,5;l7,4 l7,4;l9,2;l9,1 l9,1;l10,0",
    reply: "l1,3;l0,2 l0,2;l2,2;l1,1 l1,1;l0,0",
  },
  {
    source: "paired start 1019 after 29 plies",
    mode: "normal",
    fen: "3 1 b 0 0 0 0 0 10 n11/n08xxmd0xn01/n05s0xe0xn01xxmn02/n04xxmn06/n03xxmy0xn01a0xn04/E0xn09xxQ/n05xxMn05/n07A0xD0Mn02/n01xxMxxMn02S0xn05/n11/n07Y0xn03",
    loss: "l2,5;l1,6 l1,9;l2,8 l2,8;l1,9 l1,9;l0,10 l1,6;l1,8;l0,9 l0,10;l1,9 l0,9;l0,10",
    reply: "l7,8;l8,8 l8,8;l9,9 l9,9;l10,10 l8,5;l7,4 l7,4;l8,2;l9,1 l9,1;l10,0",
  },
] as const;

function position(fen: string) {
  const game = Game.fromFen(fen);
  if (!game) throw new Error("defense fixture must parse");
  return game;
}

function playLine(game: Game, moves: string) {
  for (const move of moves.split(" ")) {
    expect(game.playFen(move).kind, move).toBe("complete");
  }
}

function playTurn(game: Game, mode: "fast" | "normal" | "pro") {
  const turn = game.turnNumber;
  const moves: string[] = [];
  while (!game.winner && game.turnNumber === turn) {
    const before = game.toFen();
    const suggestion = game.suggestMove(mode);
    if (!suggestion) throw new Error("expected a legal move");
    expect(game.toFen()).toBe(before);
    const { inputFen, inputs, events } = suggestion;
    expect(game.preview(inputs)).toEqual({ kind: "complete", inputFen, events });
    expect(game.playFen(inputFen).kind).toBe("complete");
    moves.push(inputFen);
  }
  return moves;
}

function fastDefense(fen: string, move: string, timeoutCheck = 9) {
  const searcher = new FastSearcher();
  const game = MonsGame.fromFen(fen, false);
  const { limits, weights } = PACKED_SELECTION_PROFILES.fast;
  if (!game || !tryLoadPosition(searcher.root, game, limits.maxDepth))
    throw new Error("defense fixture must load");
  const full = searcher.search(limits, () => false, weights);
  expect(full.nodes).toBeLessThanOrEqual(limits.maxNodes);
  expect(inputArrayFen(moveToInputs(full.move))).toBe(move);

  let checks = 0;
  const limited = searcher.search(limits, () => ++checks === timeoutCheck, weights);
  expect(limited.move).toBe(full.move);
  return limited;
}

describe("defense before the final mana move", () => {
  beforeAll(() => {
    vi.spyOn(performance, "now").mockReturnValue(0);
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it.each(["fast", "normal", "pro"] as const)(
    "collects a bomb and takes the guarded supermana carrier in %s",
    (mode) => {
      const game = position(
        "0 0 w 0 0 0 0 0 5 n03y0xn03e0xn03/n02xxmn08/n06a0xn04/n03s0xn01d0Uxxmn01xxmn02/n03xxmn01xxmn05/xxQn09xxQ/n03xxMA0xxxMn01xxMn03/n06xxMY0xn03/n05D0xn05/n02xxMn02S0xn05/n03E0xn07",
      );
      const moves = playTurn(game, mode);
      expect(moves.some((move) => move.endsWith(";mb"))).toBe(true);
      expect(game.itemAt({ row: 0, column: 5 })).toMatchObject({
        mon: { kind: "drainer", color: "black", cooldown: 1 },
      });
      expect(game.itemAt({ row: 5, column: 5 })).toEqual({
        kind: "mana",
        mana: { kind: "supermana" },
      });
    },
    180_000,
  );

  it.each(["fast", "normal", "pro"] as const)(
    "uses a potion to remove the Angel and carrier while scoring in %s",
    (mode) => {
      const game = position(
        "2 0 w 0 0 0 1 0 13 n11/n02xxmn01s0xn06/n11/n04d0Un03xxmn02/n03xxma0xxxmn05/n04y0xn06/n03xxMn01xxMn03e0xn01/n06xxMn04/n11/n01xxMn06xxMY0xn01/n03E0xA0xD1xS0xn04",
      );
      playTurn(game, mode);
      expect(game.potions.white).toBe(0);
      expect(game.scores.white).toBe(3);
      for (const [column, kind] of [
        [6, "angel"],
        [5, "drainer"],
      ] as const) {
        expect(game.itemAt({ row: 0, column })).toMatchObject({
          mon: { kind, color: "black", cooldown: 1 },
        });
      }
    },
    180_000,
  );

  it.each([
    [
      "White",
      "3 3 w 0 0 0 1 0 17 n01d0xn01y0xn02a1xn04/n03xxmn07/n07xxmn03/n05xxmn01xxmn03/n11/n03E0xn06e0x/n03S0xn02A0xn04/n06xxMn04/n02xxMn05xxMn02/n01s0xn09/n05D0xn01Y1xn03",
    ],
    [
      "Black",
      "3 3 b 0 0 0 0 1 18 n03y1xn01d0xn05/n09S0xn01/n02xxmn05xxmn02/n04xxmn06/n04a0xn02s0xn03/E0xn06e0xn03/n11/n03xxMn01xxMn05/n03xxMn07/n07xxMn03/n04A1xn02Y0xn01D0xn01",
    ],
  ] as const)(
    "finishes as %s in Normal against an empty Drainer near a pool",
    (_, fen) => {
      const game = position(fen);
      const player = game.activeColor;
      const turn = game.turnNumber;
      playTurn(game, "normal");
      expect(game.winner).toBe(player);
      expect(game.turnNumber).toBe(turn);
    },
    60_000,
  );

  it("resumes the interrupted depth within the original Fast budget in game 1133", () => {
    const interrupted = fastDefense(game1133, "l0,10;l1,9");
    expect(interrupted.nodes).toBe(9 * 2_048);
    expect(interrupted.depth).toBeGreaterThanOrEqual(4);
  });

  it.each([
    ["l9,3;l8,2", paired1220],
    ["l1,7;l2,8", rotated1220],
  ])(
    "verifies the defense %s at start 1220 before the eleventh Fast check",
    (move, fen) => {
      expect(fastDefense(fen, move, 11).nodes).toBeLessThan(11 * 2_048);
    },
  );

  it.each([
    ["three-step interception in game 548", game548, "l4,6;l4,7"],
    ["two-step pool block in game 665", game665, "l8,9;l9,9"],
    ["potion-funded Mystic attack in game 691", game691, "l5,9;l4,8"],
    ["Spirit approach in game 711", game711, "l6,5;l6,4"],
    ["block beside both mana in game 803", game803, "l6,2;l7,3"],
    ["Spirit approach in paired start 1063", paired1063, "l6,5;l5,6"],
    ["pool entrance block in paired start 1073", paired1073, "l2,7;l2,8"],
  ] as const)("finds the %s before the ninth Fast clock check", (_, fen, move) => {
    const defense = fastDefense(fen, move);
    expect(defense.nodes).toBeLessThan(9 * 2_048);
  });

  it.each([
    ...losingFirstMoves.map((r) => ({ ...r, forced: true })),
    ...losingTurns,
    ...earlierDefenses,
  ])(
    "stops the winning reply in $source",
    (fixture) => {
      const { fen, reply } = fixture;
      const losses = "losses" in fixture ? fixture.losses : [fixture.loss];
      const defender = position(fen).activeColor;
      for (const loss of losses) {
        const control = position(fen);
        playLine(control, loss);
        const attacker = control.activeColor;
        const turn = control.turnNumber;
        expect(attacker).not.toBe(defender);
        if ("losses" in fixture) {
          const fresh = position(control.toFen());
          playTurn(fresh, "fast");
          expect(fresh.winner).toBe(attacker);
        }
        playLine(control, reply);
        expect(control.winner).toBe(attacker);
        expect(control.turnNumber).toBe(turn);
      }

      const modes =
        "mode" in fixture ? [fixture.mode] : (["fast", "normal", "pro"] as const);
      for (const mode of modes) {
        const game = position(fen);
        const moves = playTurn(game, mode);
        if ("forced" in fixture && fixture.forced) {
          for (const loss of losses)
            expect(moves[0], mode).not.toBe(loss.split(" ")[0]);
        }
        if (game.winner === defender) continue;
        const attacker = game.activeColor;
        expect(attacker, mode).not.toBe(defender);
        const replay = position(game.toFen());
        for (const move of reply.split(" ")) {
          if (
            replay.playFen(move).kind !== "complete" ||
            replay.activeColor !== attacker
          )
            break;
        }
        expect(replay.winner, mode).toBeUndefined();
        playTurn(game, "fast");
        expect(game.winner, mode).toBeUndefined();
      }
    },
    60_000,
  );
});
