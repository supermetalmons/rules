import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { Game } from "../../src/entrypoints/mons-rules.js";
import { THREE_PUSH_FINISH_FEN } from "./test-helper.js";

type ScoringRoute = {
  label: string;
  fen: string;
  win: string;
} & ({ choices: string; suffix?: string } | { choices?: never; suffix?: never });

const cornerExchange = {
  fen: "2 2 w 1 0 3 0 0 17 n02xxmn08/xxmn09e0x/n07Y0xn03/n04s0xd0mn02xxUn02/n05xxmS0xn04/n01y0xn09/n04xxMa0xn01A0xn03/n11/n08xxMn02/n08xxMn02/E0xxxMn03D1xn05",
  win: "l3,5;l3,6 l3,4;l3,6;l4,7 l4,7;l3,8 l3,8;l2,8 l2,8;l1,9 l1,9;l0,10 l1,0;l0,0",
};

const guardedPoolWin =
  "l3,9;l2,8 l2,8;l0,10;l1,10 l3,6;l2,7 l2,7;l1,8 l1,8;l0,9 l0,9;l0,10";
const guardedPoolSetup =
  "l2,2;l3,3 l3,3;l2,4 l2,4;l4,6 l2,10;l1,9 l2,4;l1,3 l1,3;l0,3 l1,2;l0,1";

const finalManaMoves279 =
  "l3,2;l2,1 l3,2;l2,2 l3,2;l2,3 l3,2;l3,1 l3,2;l3,3 l3,2;l4,1 l3,2;l4,2 l3,2;l4,3 l4,5;l3,4 l4,5;l3,5 l4,5;l3,6 l4,5;l4,4 l4,5;l4,6 l4,5;l5,4 l4,5;l5,6 l4,7;l3,6 l4,7;l3,7 l4,7;l3,8 l4,7;l4,6 l4,7;l4,8 l4,7;l5,6 l4,7;l5,7 l4,7;l5,8";
const clearSpirit = {
  choices: finalManaMoves279,
  win: "l9,4;l8,3 l8,3;l9,1;l8,0 l10,0;l9,1 l10,1;l10,0",
};

const threePushWin =
  "l4,2;l5,2 l5,2;l6,1 l6,1;l7,0 l7,0;l9,1;l10,1 l7,0;l8,0 l8,0;l10,0;l9,0 l8,0;l10,1;l10,0 l0,1;l0,0";
const spiritFromBaseWin =
  "l10,6;l9,5 l9,5;l9,4 l9,4;l9,2;l9,1 l9,4;l8,3 l8,3;l9,1;l10,0 l9,0;l10,0";

const routes: ScoringRoute[] = [
  {
    label: "start 662, forcing a supermana exchange before a three-point finish",
    fen: "2 0 w 0 0 0 1 1 11 n11/n11/xxmn10/n07xxmn03/n02s0xn02xxma0xxxmn03/E0xn01y0xA0xxxMd0Un03e0xn01/n11/n02xxMn01D0MS0xn05/n08xxMn02/n11/n07Y0xn01xxMn01",
    win: "l7,5;l5,5;l5,4 l7,5;l5,5;l6,4 l7,4;l6,4 l6,4;l7,3 l7,3;l8,2 l8,2;l9,1 l9,1;l10,0 l10,9;l10,10",
  },
  ...[13, 15].map((turn) => ({
    label: `relay on turn ${turn}, lining up both pushes before the two-point pickup`,
    fen: `3 3 w 1 0 1 2 0 ${turn} d0xn10/n11/n03y0xn01s0xn04e0x/n03xxmn02xxmn02xxmn01/n04a0xn02D0xn03/n10Y0x/n05xxMn05/n03xxMxxMn01S0xn04/n03A0xn04xxMn02/n11/n03E0xn07`,
    win: "l7,6;l6,6 l6,6;l4,7;l4,8 l6,6;l4,8;l3,9 l3,9;l2,8 l2,8;l1,9 l1,9;l0,10",
  })),
  {
    label: "relay toward the lower left after spending the free action",
    fen: "3 3 b 1 0 1 0 2 14 n07e0xn03/n11/n02xxmn04a0xn03/n04s0xn01xxmxxmn03/n05xxmn05/y0xn10/n03d0xn02A0xn04/n01xxMn02xxMn02xxMn03/E0xn04S0xn01Y0xn03/n11/n10D0x",
    win: "l3,4;l4,3 l4,3;l6,3;l6,2 l4,3;l6,2;l7,1 l7,1;l8,1 l8,1;l9,0 l9,0;l10,0",
  },
  {
    label: "relay toward the lower right with three pushes and a separate delivery",
    fen: "3 2 b 0 0 2 0 2 20 n01d0mn05e0xn03/n08xxmn02/n02xxmn08/n11/n05xxmn01xxmn03/n04y0xn06/n07a0xn03/n05s0xn01D0Mn03/n11/n04xxMA0xn02S0xn02/n03E0xn03Y0xn03",
    win: "l7,5;l7,7;l8,8 l7,5;l8,6 l8,6;l8,8;l9,9 l0,1;l0,0 l8,6;l7,7 l7,7;l9,9;l10,10",
  },
  {
    label: "relay toward the upper left with three pushes and a separate delivery",
    fen: "2 3 w 0 0 2 2 0 21 n03y0xn03e0xn03/n02s0xn02a0xxxmn04/n11/n03d0mn07/n03A0xn07/n04S0xn01Y0xn04/n03xxMn01xxMn05/n11/n08xxMn02/n02xxMn08/n03E0xn05D0Mn01",
    win: "l5,4;l3,3;l2,2 l5,4;l4,4 l4,4;l2,2;l1,1 l10,9;l10,10 l4,4;l3,3 l3,3;l1,1;l0,0",
  },
  {
    label: "relay along the lower edge with an exchange after two boosts",
    fen: "3 4 w 0 0 1 1 0 15 n11/n11/n11/n09a0xn01/n11/n11/n11/n06S0xn04/n06D0Mn03xxM/n11/n11",
    win: "l8,6;l9,7 l7,6;l9,7;l8,8 l7,6;l8,8;l9,9 l9,9;l8,10 l8,10;l9,10 l9,10;l10,10 l9,9;l10,10",
  },
  {
    label: "relay along the upper edge with an exchange after two boosts",
    fen: "3 4 w 0 0 1 1 0 15 n11/n11/n04a0xn01D0Mn03xxM/n06S0xn04/n11/n11/n11/n11/n11/n11/n11",
    win: "l2,6;l1,7 l3,6;l1,7;l1,8 l3,6;l1,8;l1,9 l1,9;l2,10 l2,10;l1,10 l1,10;l0,10 l1,9;l0,10",
  },
  ...[14, 16].map((turn) => ({
    label: `relay on turn ${turn}, moving the Drainer into range before an exchange`,
    fen: `4 3 b 0 0 1 0 1 ${turn} n08xxmn02/n11/n11/n11/n08s0xd0mn01/n11/n08A0xn02/n11/n11/n11/n11`,
    win: "l4,9;l3,10 l4,8;l3,10;l2,9 l4,8;l2,9;l1,9 l1,9;l0,8 l0,8;l0,9 l0,9;l0,10 l1,9;l0,10",
  })),
  {
    label: "relay with two boosts along the left edge before the exchange",
    fen: "3 4 w 0 0 1 1 0 15 n11/n11/n11/n11/n02a0xn08/n11/n01D0MS0xn08/n11/n11/n11/n02xxMn08",
    win: "l6,1;l7,0 l6,2;l7,0;l8,0 l6,2;l8,0;l9,1 l9,1;l10,2 l10,2;l10,1 l10,1;l10,0 l9,1;l10,0",
  },
  ...[14, 16].map((turn) => ({
    label: `relay on turn ${turn}, clearing the corner after a Demon step`,
    fen: `0 2 b 0 0 1 0 2 ${turn} n01xxmn03d0xn05/n11/n03a0xn03xxmxxmn02/n11/n02s0xxxmn01xxmn05/n01y0xn09/n04e0xxxMY0xxxMn03/n03A0xn02xxMn04/n02D0Un03S0xn04/n01xxMn09/E0xn10`,
    win: threePushWin,
  })),
  ...[14, 16].map((turn) => ({
    label: `relay on turn ${turn}, approaching the corner from the left edge`,
    fen: `0 2 b 0 0 3 0 2 ${turn} n01xxmn03d0xn05/n11/n03a0xn03xxmxxmn02/n11/n03xxmn01xxmn05/n01y0xn09/s0xn04xxMY0xxxMn03/n03A0xn01e0xxxMn04/n02D0Un03S0xn04/n01xxMn09/E0xn10`,
    win: "l6,0;l7,0 l7,0;l9,1;l10,1 l7,0;l8,0 l8,0;l10,0;l9,0 l8,0;l10,1;l10,0 l0,1;l0,0",
  })),
  {
    label: "relay with a potion to pass supermana to the exchange square",
    fen: "3 1 w 0 0 0 1 0 17 d0xn05a1xn04/n07xxmn03/n03xxmE0xn03xxmn02/n11/n03S0xn07/n04s0xn01y0xn04/n03xxMxxUY0xn05/n03A0xn03e0xn03/n04D0Mn03xxMn02/n02xxMn08/n11",
    choices:
      "l4,3;l2,3;l1,2 l4,3;l2,3;l1,4 l4,3;l2,3;l2,2 l4,3;l2,3;l3,2 l4,3;l2,3;l3,3 l4,3;l2,3;l3,4 l4,3;l2,4;l1,3 l4,3;l2,4;l1,5 l4,3;l2,4;l2,5 l4,3;l2,4;l3,3 l4,3;l2,4;l3,5 l4,3;l6,3;l5,2 l4,3;l6,3;l5,3 l4,3;l6,3;l6,2 l4,3;l6,3;l7,2 l4,3;l6,5;l7,5",
    win: "l4,3;l6,4;l7,4 l8,4;l7,4 l7,4;l8,3 l8,3;l8,2 l8,2;l9,1 l9,1;l10,0",
  },
  {
    label: "relay from base after two Drainer steps",
    fen: "3 3 w 0 0 2 1 0 21 n04s1xn01a0xn04/n01D0xn09/n07xxmn03/n02xxMn01d0mn06/n07xxmn03/n03A0xn03y0xn03/n11/n11/n04e0xn02xxMn03/xxMn01xxMn08/n03E1xn02S0xY0xn03",
    win: spiritFromBaseWin,
  },
  {
    label: "relay from base after an ally moves and the Drainer leaves a pool",
    fen: "3 3 w 0 0 0 1 0 21 D0xn03s1xn01a0xn04/n11/n07xxmn03/n02xxMn01d0mn06/n07xxmn03/n03A0xn03y0xn03/n11/n11/n04e0xn02xxMn03/xxMn01xxMn08/n03E1xn02S0xY0xn03",
    choices: "l5,3;l4,3 l5,3;l6,2 l10,7;l9,6",
    suffix: "l0,0;l1,1",
    win: spiritFromBaseWin,
  },
  {
    label: "relay to both upper pools after moving the Angel",
    fen: "1 3 b 0 0 2 0 1 20 n07e0xn03/n01xxmn01E0xs0xn01a0xn04/n08xxmn02/d0xn06xxmn03/n05xxmy0xn01xxMn02/n06Y0xD0xn03/n05xxMn01A0xn03/n11/n02xxMn08/n02xxMn08/n06S1xn04",
    win: "l1,4;l1,5 l1,5;l2,6 l2,6;l2,8;l1,9 l2,6;l1,7 l1,7;l1,9;l0,10 l1,1;l0,0",
  },
  ...[25, 27].map((turn) => ({
    label: `relay on turn ${turn} from column six, boosting the supermana carrier`,
    fen: `3 3 w 0 0 1 0 0 ${turn} d0xn03s1xn06/n03xxmn01e0xa0xn04/n11/n11/n06Y0xn04/E0xn04D0Un05/n05A0xn05/n04y0xxxMxxMn04/n11/n01xxMn04S0xn01xxMn02/n11`,
    win: "l5,5;l6,6 l6,6;l7,7 l9,6;l7,7;l8,8 l8,8;l9,9 l9,9;l10,10",
  })),
  ...[25, 27].map((turn) => ({
    label: `relay on turn ${turn} from column seven, boosting the supermana carrier`,
    fen: `3 3 w 0 0 1 0 0 ${turn} d0xn03s1xn06/n03xxmn01e0xa0xn04/n11/n11/n06Y0xn04/E0xn04D0Un05/n05A0xn05/n04y0xxxMxxMn04/n11/n01xxMn05S0xxxMn02/n11`,
    win: "l5,5;l6,6 l6,6;l7,7 l9,7;l7,7;l8,8 l8,8;l9,9 l9,9;l10,10",
  })),
  {
    label: "relay delivering two friendly mana at the upper right pool",
    fen: "3 3 b 0 0 0 0 0 20 n05d0xa0xn04/n04E0xs0xn03xxmn01/n02xxmn04xxmn03/n11/n05xxmn05/n03y0xn07/n05xxMn05/n05e0xn05/n01xxMn06Y0xn02/n04S0xn06/n04A0xD1xn02xxMn02",
    choices: "l7,5;l6,4 l7,5;l6,6 l7,5;l7,4 l7,5;l7,6 l5,3;l5,2 l5,3;l6,2",
    win: "l0,5;l1,6 l1,6;l2,7 l1,5;l2,7;l1,8 l1,8;l0,9 l0,9;l0,10 l1,9;l0,10",
  },
  {
    label: "continuing a Spirit relay after two steps away from the pool",
    fen: "3 3 w 0 0 2 1 0 21 D0xn03s1xn01a0xn04/n11/n07xxmn03/n02xxMn01d0mn06/n07xxmn03/n07y0xn03/n03A0xn07/n11/n04e0xn02xxMn03/xxMn01xxMn04Y0xn03/n03E1xn02S0xn04",
    win: spiritFromBaseWin,
  },
  {
    label: "review 0, clearing the corner after the Drainer and Spirit relay",
    fen: "2 0 w 0 0 0 1 0 15 n03y0xn07/n04s0xn06/n02xxmn04Y0xxxmn02/n05xxmn05/n02a0xd0Mxxmn06/n11/n06A0xn04/n04xxMxxMD0mS0xxxMn02/n11/n11/n03E0xn05xxMe0x",
    choices:
      "l10,3;l9,2 l10,3;l9,3 l10,3;l9,4 l10,3;l10,2 l6,6;l5,6 l6,6;l5,7 l6,6;l6,5 l6,6;l6,7 l2,7;l1,6 l2,7;l1,7 l2,7;l1,8 l2,7;l2,6 l2,7;l3,6 l2,7;l3,7 l2,7;l3,8",
    win: "l7,6;l8,7 l8,7;l9,8 l7,7;l9,8;l9,9 l7,7;l8,8 l8,8;l10,10;l9,10 l9,9;l10,10 l10,9;l10,10",
  },
  {
    label: "review 4, clearing the corner after a straight Drainer step",
    fen: "2 0 w 0 0 1 1 0 15 n03y0xn07/n04s0xn06/n02xxmn04Y0xxxmn02/n05xxmn05/n02a0xd0Mxxmn06/n11/n06A0xn04/n04xxMxxMn01S0xxxMn02/n06D0mn04/n11/n03E0xn05xxMe0x",
    win: "l8,6;l9,7 l9,7;l9,8 l7,7;l9,8;l9,9 l7,7;l8,8 l8,8;l10,10;l9,10 l9,9;l10,10 l10,9;l10,10",
  },
  {
    label:
      "review 17, moving the Angel aside to deliver supermana without chasing a pickup",
    fen: "3 3 b 0 0 1 0 0 32 n07e1xxxmn02/n03xxmn07/n03D0Mn07/n02s0xa0xd0Un06/n04Y0xn06/n11/n03S0xn07/n04y0xA0xn01E0xn01xxMn01/n11/n11/n11",
    win: "l3,3;l2,4 l3,4;l3,3 l3,3;l2,2 l2,2;l1,1 l3,2;l1,1;l0,0",
  },
  {
    label: "review 18, bringing the Drainer to a two-point pickup before three pushes",
    fen: "4 3 b 0 0 0 0 2 16 n11/n02y0xn06e0xn01/n02xxmn02xxmn05/n04xxmn06/n05xxma0xn04/n04xxMn04Y0xn01/n04d0xn01xxMn02s0xn01/n06S0xn04/n01D0xA0xn05E0xn02/n11/n11",
    choices:
      "l1,9;l0,8 l1,9;l0,9 l1,9;l0,10 l1,9;l1,8 l1,9;l1,10 l1,9;l2,8 l1,9;l2,9 l1,9;l2,10 l4,6;l3,5 l4,6;l3,6 l4,6;l3,7 l4,6;l4,7 l4,6;l5,6 l4,6;l5,7 l1,2;l0,1 l1,2;l0,2 l1,2;l0,3 l1,2;l1,1 l1,2;l1,3 l1,2;l2,1 l1,2;l2,3",
    win: "l6,4;l7,5 l7,5;l6,6 l6,9;l8,8;l7,8 l6,6;l7,7 l6,9;l7,7;l8,8 l6,9;l8,8;l9,9 l9,9;l10,10",
  },
  {
    label: "review 39, scoring twice with a Spirit and a mana step",
    fen: "0 3 b 0 0 1 0 0 18 n04s0xn01a1xn02xxme0x/n02xxmn06xxmn01/n11/n03y0xn01E0xn05/n06d0Un04/n11/n01xxMn02Y0xxxMA0xS0xn03/n04xxMn02D0mn03/n11/n09xxMn01/n11",
    win: "l0,4;l1,5 l1,5;l1,6 l0,10;l1,10 l1,6;l1,7 l1,7;l0,9;l0,10 l1,9;l0,10",
  },
  {
    label: "review 40, clearing the rotated route for the loaded Drainer",
    fen: "3 3 w 0 0 1 0 0 33 n11/n11/n11/n01xxmn01e0xn01a0xY0xn04/n07s0xn03/n11/n06y0xn04/n06D0UA0xS0xn02/n07d0mn03/n07xxMn03/n02xxME1xn07",
    win: "l7,7;l6,7 l7,6;l7,7 l7,7;l8,8 l8,8;l9,9 l7,8;l9,9;l10,10",
  },
  {
    label: "review 41, keeping both potion pushes for the two-point delivery",
    fen: "3 4 w 1 0 0 2 0 17 n11/n11/n08a0xd0xn01/n03e0xs0xn06/n01S0xn02xxmn01D0xn04/n01y0xn04xxmn04/n04A0xxxMn05/n06xxMn04/n05xxMn02xxMn02/n01E0xn06Y0xn02/n11",
    win: "l4,6;l4,5 l4,5;l4,4 l4,4;l4,3 l4,1;l4,3;l3,2 l3,2;l2,1 l4,1;l2,1;l1,1 l1,1;l0,0",
  },
  {
    label: "review 42, taking a boost after bringing the Spirit off base",
    fen: "3 0 w 0 0 1 1 0 17 n03y0xn02a1xn04/n11/n02xxmd0xn07/n02xxmn03xxmn04/n05E0xs0xe0xn03/n05xxUD0mn04/n11/n03xxMxxMxxMA0xn01xxMn02/n11/n05S0xn03Y0xn01/n11",
    win: "l5,6;l6,6 l6,6;l7,7 l9,5;l7,7;l8,7 l9,5;l8,7;l9,8 l9,8;l10,9 l10,9;l10,10",
  },
  {
    label: "review 43, clearing the opposite corner after a relay",
    fen: "0 2 b 0 0 0 0 1 16 E0xxxmn05e0xn03/n11/n11/n02xxms0xd0Mxxmxxmn04/n04a0xn06/n11/n06xxMD0mA0xn02/n05xxMn05/n02xxMy0xn04xxMn02/n06S0xn04/n07Y0xn03",
    choices:
      "l0,7;l0,8 l0,7;l1,6 l0,7;l1,7 l0,7;l1,8 l4,4;l4,3 l4,4;l4,5 l4,4;l5,3 l4,4;l5,4 l8,3;l7,2 l8,3;l7,3 l8,3;l7,4 l8,3;l8,4 l8,3;l9,2 l8,3;l9,3 l8,3;l9,4",
    win: "l3,4;l2,3 l2,3;l1,2 l3,3;l1,2;l1,1 l3,3;l2,2 l2,2;l0,0;l1,0 l1,1;l0,0 l0,1;l0,0",
  },
  {
    label: "review 47, clearing the opposite corner after a straight Drainer step",
    fen: "0 2 b 0 0 1 0 1 16 E0xxxmn05e0xn03/n11/n04d0Mn06/n02xxms0xn01xxmxxmn04/n04a0xn06/n11/n06xxMD0mA0xn02/n05xxMn05/n02xxMy0xn04xxMn02/n06S0xn04/n07Y0xn03",
    win: "l2,4;l1,3 l1,3;l1,2 l3,3;l1,2;l1,1 l3,3;l2,2 l2,2;l0,0;l1,0 l1,1;l0,0 l0,1;l0,0",
  },
  {
    label: "review 59, choosing a double boost around a blocked pickup",
    fen: "0 3 b 0 0 1 0 1 18 n11/n01y0xn03s0xn05/n11/n02xxmn01a0xxxmxxmxxmn03/n11/n04d0MxxUn05/n03E0xS0xe0xn05/n04xxMn03xxMn02/n07D0xxxMn02/n11/n04A1xn02Y0xn03",
    win: "l5,4;l4,3 l4,3;l3,3 l1,5;l3,3;l2,3 l1,5;l2,3;l1,2 l1,2;l0,1 l0,1;l0,0",
  },
  {
    label: "review 63, taking the same double boost on the earlier turn",
    fen: "0 3 b 0 0 1 0 1 16 n11/n01y0xn03s0xn05/n11/n02xxmn01a0xxxmxxmxxmn03/n11/n04d0MxxUn05/n03E0xS0xe0xn05/n04xxMn03xxMn02/n07D0xxxMn02/n11/n04A1xn02Y0xn03",
    win: "l5,4;l4,3 l4,3;l3,3 l1,5;l3,3;l2,3 l1,5;l2,3;l1,2 l1,2;l0,1 l0,1;l0,0",
  },
  {
    label: "review 64, setting up the last point in a four-point finish",
    fen: "1 1 w 0 0 0 2 0 19 n02xxmn08/n03d0xn02e0xn01xxmn02/n02a0xn08/n04s0xn06/n05xxmY0xn04/n06A0xxxmn03/n03xxMn02D0US0xn03/n04xxMn01y0xn04/n08xxMn02/n11/n03E1xn05xxMn01",
    choices: "l5,6;l4,7 l5,6;l6,5",
    win: "l6,7;l8,8;l9,9 l6,6;l7,7 l7,7;l8,8 l6,7;l7,7 l7,7;l9,9;l10,10 l8,8;l9,9 l7,7;l9,9;l10,10 l10,9;l10,10",
  },
  {
    label: "review 66, starting a four-point relay with the Spirit already closer",
    fen: "1 1 w 0 0 1 2 0 19 n02xxmn08/n03d0xn02e0xn01xxmn02/n02a0xn08/n04s0xn06/n05xxmY0xn04/n06A0xxxmn03/n03xxMn02D0Un01S0xn02/n04xxMn01y0xn04/n08xxMn02/n11/n03E1xn05xxMn01",
    win: "l6,8;l8,8;l9,9 l6,6;l7,7 l7,7;l8,8 l6,8;l7,7 l7,7;l9,9;l10,10 l8,8;l9,9 l7,7;l9,9;l10,10 l10,9;l10,10",
  },
  {
    label: "review 67, finishing with two pushes after the free action is spent",
    fen: "1 1 w 0 0 0 2 0 19 n02xxmn08/n03d0xn02e0xn01xxmn02/n02a0xn08/n04s0xn06/n05xxmY0xn04/n06A0xxxmn03/n03xxMn02D0US0xn03/n04xxMn01y0xn04/n08xxMn02/n11/n03E1xn05xxMn01",
    choices:
      "l6,7;l4,5;l3,5 l6,7;l4,5;l3,6 l6,7;l4,5;l4,4 l6,7;l4,5;l5,4 l6,7;l4,6;l3,5 l6,7;l4,6;l3,6 l6,7;l4,6;l3,7 l6,7;l4,6;l4,7",
    win: "l6,7;l8,8;l9,9 l6,6;l7,7 l6,7;l7,8 l7,8;l9,9;l10,10 l7,7;l8,8 l8,8;l9,9 l9,9;l10,10 l10,9;l10,10",
  },
  {
    label:
      "review 75, finishing the opposite four-point relay after spending the free action",
    fen: "1 1 b 0 0 0 0 2 20 n01xxmn05e1xn03/n11/n02xxmn08/n04Y0xn01xxmn04/n03s0xd0Un02xxmn03/n03xxMa0xn06/n04y0xxxMn05/n06S0xn04/n08A0xn02/n02xxMn01E0xn02D0xn03/n08xxMn02",
    choices:
      "l4,3;l6,4;l6,3 l4,3;l6,4;l7,3 l4,3;l6,4;l7,4 l4,3;l6,4;l7,5 l4,3;l6,5;l5,6 l4,3;l6,5;l6,6 l4,3;l6,5;l7,4 l4,3;l6,5;l7,5",
    win: "l4,3;l2,2;l1,1 l4,4;l3,3 l4,3;l3,2 l3,2;l1,1;l0,0 l3,3;l2,2 l2,2;l1,1 l1,1;l0,0 l0,1;l0,0",
  },
  {
    label: "review 84, moving the carrier while preserving the nearby scoring step",
    fen: "2 2 w 0 0 1 0 0 31 n07e1xn03/n09xxmn01/n02a0xn08/n11/n11/n03s0xn01xxUy0xn04/n01S0xn04Y0xn04/n03A0xn07/n01d0mD0mn08/n01xxMn06xxMn02/E0xxxMn09",
    win: "l10,0;l9,0 l6,1;l7,0 l7,0;l9,1;l10,0 l8,2;l9,1 l9,1;l10,0",
  },
  {
    label: "review 85, scoring at both pools with the Spirit on the upper rank",
    fen: "1 1 b 0 0 1 0 1 18 n01xxmn01y0xn02a1xe0xn03/n08xxmn02/n07s0xn03/n07d0Un03/n03xxmn01xxmn03Y0xn01/n03D0xn07/n04A0xxxMn05/n01xxMn01E0xn07/n01xxMn03xxMn05/n03S0xn07/n11",
    win: "l3,7;l2,8 l2,8;l1,9 l1,9;l0,10 l2,7;l3,7 l3,7;l1,8;l1,9 l3,7;l1,9;l0,10 l0,1;l0,0",
  },
  {
    label: "review 86, scoring at both pools with the Spirit one rank lower",
    fen: "1 1 b 0 0 1 0 1 18 n01xxmn01y0xn02a1xe0xn03/n08xxmn02/n11/n07d0Un03/n03xxmn01xxms0xn02Y0xn01/n03D0xn07/n04A0xxxMn05/n01xxMn01E0xn07/n01xxMn03xxMn05/n03S0xn07/n11",
    win: "l3,7;l2,8 l2,8;l1,9 l1,9;l0,10 l4,6;l3,7 l3,7;l1,8;l1,9 l3,7;l1,9;l0,10 l0,1;l0,0",
  },
  {
    label: "review 87, scoring at both pools when the Spirit starts behind the carrier",
    fen: "1 1 b 0 0 1 0 1 18 n01xxmn01y0xn02a1xe0xn03/n08xxmn02/n11/n07d0Un03/n03xxmn01xxmn01s0xn01Y0xn01/n03D0xn07/n04A0xxxMn05/n01xxMn01E0xn07/n01xxMn03xxMn05/n03S0xn07/n11",
    win: "l3,7;l2,8 l2,8;l1,9 l1,9;l0,10 l4,7;l3,7 l3,7;l1,8;l1,9 l3,7;l1,9;l0,10 l0,1;l0,0",
  },
  {
    label: "start 497, keeping a two-point Spirit push beside the final scoring step",
    fen: "2 2 w 0 0 0 1 0 9 n07e0xn02d0x/n08xxmn02/n04s0xn01a0xxxmn03/n04xxmn06/n11/y0xn09D0x/n03xxMn01xxMn05/n04xxMn02xxMn03/n04A0xS0xn05/n11/n03E0xn03Y0xn01xxMn01",
    win: "l8,5;l7,5 l7,5;l6,6 l6,6;l5,6 l5,6;l4,6 l4,6;l3,7 l3,7;l1,8;l1,9 l3,7;l1,9;l0,10 l10,9;l10,10",
  },
  {
    label:
      "start 1292, forcing the opposing Drainer to exchange supermana before pickup",
    fen: "3 3 b 0 0 0 0 0 18 d0xn10/n08xxmn02/n01y0xD0Un03Y0xn04/n01xxmn03xxmn05/n04a0xs0xn05/n06e0xn04/n07xxMn03/E0xn10/n04S0xn06/n03xxMn07/n04A1xn03xxMn02",
    win: "l0,0;l1,1 l4,5;l3,4 l3,4;l2,2;l3,1 l1,1;l2,2 l2,2;l1,1 l1,1;l0,0",
  },
  {
    label: "start 1019, choosing a second two-point target across the board",
    fen: "2 0 w 0 0 0 1 0 11 n05d1xn03xxmn01/n06s0xn04/n08xxmn02/n04xxmn06/n03xxmn01e0xn05/n03y0xxxmn01a0xn03Y0x/n04E0xxxMn01xxMn03/n03xxMS0xn06/n03xxMn07/n11/n04A1xn04xxMD0x",
    win: "l7,4;l7,5 l7,5;l6,6 l6,6;l5,7 l5,7;l4,6 l4,6;l2,8;l1,9 l4,6;l3,7 l3,7;l1,9;l0,10 l10,9;l10,10",
  },
  {
    label: "start 199, moving an ally to open a detour around two blockers",
    fen: "3 4 w 0 0 0 0 0 29 n11/d0xy0xE0xn08/n01D0UA0xn02s0xn03xxmn01/n08S0xn02/n05a0xn05/n11/n06Y0xn04/n04xxMn04e0xn01/n09xxMn01/n11/n11",
    win: "l1,2;l0,2 l2,1;l1,2 l1,2;l0,1 l0,1;l0,0",
  },
  {
    label: "start 448, bringing a pickup closer to the empty Drainer on a pool",
    fen: "3 4 b 0 0 0 0 0 14 n10d0x/n06a0xn02Y0xn01/n05s0xn02xxme0xn01/n04xxmn06/n11/n03y0xxxMn06/n03S0xn07/n04xxMn06/n01xxMn09/n08xxMn02/n03E0xA0xn05D0x",
    win: "l2,5;l2,6 l2,6;l2,8;l1,8 l0,10;l0,9 l0,9;l1,8 l1,8;l0,9 l0,9;l0,10",
  },
  {
    label: "start 760, walking a carrier home while a separate mana can score",
    fen: "3 0 w 0 0 0 1 0 17 y0xn04d1xn05/n11/n01xxmn09/n06xxme0xn03/n04a0xs0xn01xxmn01Y0xn01/n03D0MxxMxxUxxmn04/n11/n03A0xn02xxMn04/n11/n05E0xn05/n01xxMn04S0xn04",
    win: "l5,3;l6,3 l6,3;l7,2 l7,2;l8,1 l8,1;l9,0 l9,0;l10,0 l10,1;l10,0",
  },
  {
    label: "start 843, finishing a five-step delivery without swapping the carry",
    fen: "4 3 w 0 0 0 0 0 27 n07e0xn02d0x/n05a0xn05/n06s0xn04/n06Y0xE0xxxmn02/n07A0xxxmn02/n08D0Mn01xxM/n11/n11/n04S0xn03xxMn02/n09y0xn01/n11",
    win: "l5,8;l6,9 l6,9;l7,8 l7,8;l8,9 l8,9;l9,10 l9,10;l10,10",
  },
  {
    label: "start 937, pushing friendly mana toward a waiting Drainer",
    fen: "4 1 w 0 0 0 0 0 13 n03y0xn07/n11/n01xxmn08e0x/n11/n05xxmn01xxmS0xn02/E0xn06Y0xn03/n05a0xn05/n04xxMs0xn02xxMn02/n02xxMn02A0xn01xxMn03/n08d0Mn02/n10D0x",
    win: "l4,8;l5,8 l5,8;l7,8;l8,8 l10,10;l9,9 l9,9;l8,8 l8,8;l9,9 l9,9;l10,10",
  },
  {
    label: "opening 18, taking the other Drainer's mana and passing it to our own",
    fen: "2 0 w 0 0 0 1 0 9 n07e0xn03/n03xxmn01s0xn05/n05xxmn05/n07xxmn03/n05xxUn01S0xn03/n02y0xn01d0mn01a0xn04/n03D0xxxMn01xxMn04/n03xxMn01xxMn05/n11/n09xxMn01/n03E0xA1xn02Y0xn03 1",
    win: "l4,7;l3,6 l3,6;l5,4;l4,5 l3,6;l5,4;l6,3 l6,3;l7,2 l7,2;l8,1 l8,1;l9,0 l9,0;l10,0 l9,9;l10,10",
  },
  {
    label: "start 846, stepping sideways for a Spirit push around blocked squares",
    fen: "4 4 w 0 0 0 0 0 25 n05d1xn01e0xn03/n11/n03xxmn03Y0xn03/n11/n04a0xn02xxmn03/n03S0xn07/n06A0xn04/n11/n03xxMn02xxmn04/n01y0xn06xxMn02/n01E0xn03D0xn04s0x",
    win: "l10,5;l9,4 l9,4;l8,3 l8,3;l7,2 l5,3;l7,2;l8,1 l8,1;l9,0 l9,0;l10,0",
  },
  {
    label: "start 1316, moving the Spirit off base to help the second point",
    fen: "3 2 w 0 0 0 0 0 17 n05d0xn05/n11/n02xxmE0xn07/n05xxmxxmn04/n03y0xn03s0xn03/n06a0xn04/n04xxMn06/n04A0xn01xxMn04/n02e0xD0Mn07/n02xxMn06Y0xn01/n06S0xn04",
    win: "l10,6;l9,5 l9,5;l8,4 l8,4;l9,2;l9,1 l8,3;l9,2 l9,2;l10,1 l10,1;l10,0 l9,1;l10,0",
  },
  {
    label: "start 1134, allowing the Spirit to collect a potion for the third push",
    fen: "0 2 b 0 0 0 0 1 8 n03y0xn02a0xe0xn03/n11/n02xxmn08/n03s0xxxmn01xxmn01xxmn02/n05D0mn05/xxQn03A0xn05d0x/n06xxMxxMn03/n03xxMn02xxMS0xn03/n01xxME0xn04Y0xn03/n11/n11",
    win: "l3,3;l3,2 l3,2;l4,1 l4,1;l2,2;l1,1 l4,1;l5,0;mp l5,0;l6,0 l6,0;l8,1;l9,0 l6,0;l7,0 l7,0;l9,0;l10,0 l1,1;l0,0",
  },
  {
    label: "start 1083, switching to a second target within reach of two pushes",
    fen: "3 0 w 0 0 0 1 0 19 n01xxmn02s0xn01a1xn04/n11/n01xxmn04xxmn04/n05y0xn05/n05xxmxxmn04/n06d0Mn01Y0xn02/n05xxMn01e0xn03/n06S0xn04/n02xxMn08/n02xxMn08/n03E0xA0xD1xn05",
    win: "l7,6;l7,5 l7,5;l6,4 l6,4;l5,3 l5,3;l4,2 l4,2;l2,1;l1,0 l4,2;l3,1 l3,1;l1,0;l0,0",
  },
  {
    label: "start 1151, using the Demon when the shortest Mystic path is blocked",
    fen: "4 1 w 0 0 0 0 0 19 n11/y0xn07xxmn02/n02xxmn05xxmn02/n11/n06xxms0xn03/n02E0xn01Y0xn02S0xn03/n03d0xxxMn02a0xn03/n11/n02A0xn08/n01D0Mn09/e0xn01xxMn08",
    win: "l5,2;l6,1 l6,1;l7,0 l7,0;l8,0 l8,0;l10,0 l10,0;l10,1 l9,1;l10,0",
  },
  {
    label:
      "rotated start 165, saving a push for the other pool after a Drainer delivery",
    fen: "3 3 b 0 0 0 0 1 16 n11/n02y0xs0xn07/n02D0mn08/n03xxmn07/n06a0xn02S0xn01/n02xxmn03xxMn04/n01E0xn02e0xn01A0xn04/n03xxMn02xxMn04/n08xxmn02/n08Y0xn02/n10d0x 9",
    win: "l1,3;l2,4 l2,4;l2,2;l3,3 l10,10;l9,9 l9,9;l8,8 l8,8;l9,9 l9,9;l10,10 l2,4;l2,2;l1,1 l1,1;l0,0",
  },
  {
    label: "rotated start 1114, passing a two-point pickup to the Drainer in time",
    fen: "4 3 b 0 0 0 0 1 16 n11/n11/n08xxmn02/n02xxmn03xxmn04/n03s0xa0xn01xxmn04/n06e0xn04/n02y0xn01xxMn01A0xn01S0xn02/n04xxMn06/n02E0xn05Y0xn02/n11/n01d0xn03D1xn05",
    win: "l4,3;l5,2 l10,1;l9,2 l5,2;l7,4;l8,3 l5,2;l6,1 l6,1;l8,3;l9,2 l9,2;l9,1 l9,1;l10,0",
  },
  {
    label: "start 972, setting up two scores before spending potions on combat",
    fen: "3 0 w 0 0 0 2 0 15 n04s1xn06/n02xxmn04d0mn03/n06a0xn02xxmn01/n04xxmn06/n03xxmE0xn06/n03y0xn07/n03xxMn07/n04xxMn06/n04D0Mn06/n04A0xn01e0xn01xxMn02/n06S0xY1xn03",
    win: "l10,6;l9,5 l9,5;l8,6 l8,6;l7,4;l7,3 l8,6;l9,8;l9,9 l8,6;l8,4;l7,3 l7,3;l8,2 l8,2;l9,1 l9,1;l10,0 l9,9;l10,10",
  },
  {
    label:
      "start 927, boosting the Drainer twice for a two-point delivery and a mana step",
    fen: "2 0 w 0 0 0 1 1 13 n02xxmn04e0xn03/n11/n07xxmn03/n01s0xn01d0xa0xxxmn01xxmn03/n01y0xn09/n03E0xxxMn02xxUn03/n03xxMn02S0xn01Y0xn02/n03A0xxxMn06/n07D0xxxMn02/n11/n09xxMn01",
    win: "l6,6;l6,5 l8,7;l7,8 l6,5;l5,7;l6,7 l6,5;l6,7;l7,8 l7,8;l8,9 l8,9;l9,9 l9,9;l10,10 l10,9;l10,10",
  },

  {
    label: "start 127, taking the winning mana while clearing a Demon attack lane",
    fen: "2 4 b 0 0 0 0 0 16 n06a0xn01d0xe0xE0x/n08xxmn02/n11/n04s0xn06/n03xxmn01xxmn05/n03xxMn03y0xn03/n04A0xn02xxMn03/n11/n07xxMn03/n05S0xn05/n05D0xn01Y0xn03",
    win: "l0,8;l1,8 l0,9;l0,8 l0,8;l0,10 l1,8;l0,9 l0,10;l1,10 l0,9;l0,10",
  },
  {
    label: "start 1118, leaving time for the Spirit after tied Drainer steps",
    fen: "3 2 w 0 0 0 0 0 23 n06a1xe0xn03/n11/n02xxmd0xn07/n11/n03xxmE0xn01s0xn04/n04Y0xn01xxmn04/n11/n05xxMn05/n04D0xn03xxMn02/n01xxMn02A0xn01y0xn01xxMn02/n06S0xn04",
    win: "l10,6;l9,5 l9,5;l7,5;l8,4 l8,4;l8,3 l8,3;l9,2 l9,2;l10,1 l10,1;l10,0 l9,1;l10,0",
  },
  {
    label:
      "start 1202, carrying the first point before pushing the second onto the same pool",
    fen: "3 3 w 0 0 0 0 0 25 n05d1xn05/n08xxmn02/n11/n04y0xn06/n06e0xn04/n11/n04xxUa0xn05/n03A0xxxMn06/n03D0xS0xY0xn02xxMn02/s0xxxMn01xxMn07/E0xn10",
    win: "l8,3;l9,3 l9,3;l8,2 l8,2;l9,1 l10,0;l10,1 l9,1;l10,0 l8,4;l8,2;l9,1 l9,1;l10,0",
  },
  {
    label: "start 759, lining up a four-point finish with both Drainers",
    fen: "4 1 b 0 0 0 0 0 22 n01xxmn01y0xn07/n05a0xn01e0xn03/n07xxmxxmn02/n11/n11/n01E0xn02xxmn01xxMY0xn03/n02s0xn08/n01d0Mn09/n04S0xn06/n01D0Mn09/n04A0xn06",
    win: "l6,2;l7,2 l7,1;l8,0 l8,0;l9,0 l9,0;l10,0 l10,0;l9,0 l7,2;l9,1;l10,0",
  },
  {
    label: "start 759, delivering before pushing the other Drainer into the pool",
    fen: "4 1 b 0 0 1 0 0 22 n01xxmn01y0xn07/n05a0xn01e0xn03/n07xxmxxmn02/n11/n11/n01E0xn02xxmn01xxMY0xn03/n11/n01d0Ms0xn08/n04S0xn06/n01D0Mn09/n04A0xn06",
    win: "l7,1;l8,0 l8,0;l9,0 l9,0;l10,0 l10,0;l9,0 l7,2;l9,1;l10,0",
  },
  {
    label: "start 376, following the second tied Spirit approach to supermana",
    fen: "2 3 b 0 0 0 0 1 14 n06a0xn01e0xn02/n11/n11/n02xxmn02s0xxxmn01xxmn02/n05xxmn05/n11/n02y0xn04xxMn03/n07xxUn03/n02A0xD0Mn03Y0xn03/n06S0xn04/n03E0xn06d0x",
    win: "l3,5;l4,6 l4,6;l5,6 l10,10;l9,9 l5,6;l7,7;l8,8 l5,6;l6,6 l6,6;l8,8;l9,9 l9,9;l10,10",
  },
  {
    label: "start 576, pushing the opposing carrier twice after vacating the pool",
    fen: "3 1 w 0 0 0 1 0 19 n01xxmy0xn07D0x/n05s0xn01xxmn03/n08d0mn02/n11/n05xxmn05/n03E0xn02a0xn04/n03xxMe0xn06/n04xxMn01Y0xS0xn03/n03xxMn04xxMn02/n11/n04A0xn06",
    win: "l7,7;l6,8 l6,8;l5,9 l0,10;l0,9 l5,9;l4,10 l4,10;l2,8;l1,9 l4,10;l3,9 l3,9;l1,9;l0,10",
  },
  {
    label: "start 539, leaving the Spirit base before setting up two scores",
    fen: "2 3 b 0 0 0 0 0 18 n04s0xn01a0xn04/n02y0xn08/n02xxmn04xxmn03/n02A0xd0mn07/n05xxmn05/n11/n11/n06xxMn04/n02xxMn02xxMS0xn04/n02xxMn06e0xn01/n03E1xn03Y0xn02D0x",
    win: "l0,4;l1,4 l1,4;l2,2;l1,1 l3,3;l2,2 l2,2;l2,1 l2,1;l1,0 l1,0;l0,0 l1,1;l0,0",
  },
  {
    label:
      "start 928, positioning the Demon before the Drainer vacates its attack lane",
    fen: "0 3 b 0 0 0 0 0 24 n11/n02xxmn02y0xn05/n11/n06xxUxxmn02S0x/n02xxmn08/E0xn05a0xn04/n05xxMn05/n05A0xn05/n11/n04s0xxxMn02xxMe0xxxm/n05D1xn03d0MY0x",
    win: "l9,9;l10,8 l10,9;l9,9 l10,8;l10,10 l10,10;l10,9 l9,9;l10,10",
  },
  {
    label: "start 1010, clearing the diagonal for a Spirit push off the pool",
    fen: "4 4 w 0 0 0 0 0 25 n05d1xn05/n11/n03E0xn07/n04y0xn01s0xn02Y0xn01/n11/n02xxMn08/n05xxMn01S0xn03/n08D0mn02/n09e0xxxM/n11/n04A1xn05a0x",
    win: "l7,8;l8,8 l6,7;l7,7 l8,8;l9,9 l7,7;l8,8 l8,8;l10,10;l9,10 l9,9;l10,10",
  },
  {
    label: "start 792, helping the second mana instead of chasing the opposing carrier",
    fen: "3 3 w 0 0 0 0 0 19 n06a1xn04/n11/n02y0xn08/n04xxmn06/n03E0xn02s0xn04/n06xxmn04/n04e0xn02xxMn03/n07Y0xn03/xxMn01xxMn02S0xn05/d0Mn03A0xn06/D0xn10",
    win: "l8,5;l8,4 l10,0;l9,1 l9,1;l8,0 l8,0;l9,1 l9,1;l10,0 l8,4;l8,2;l9,1 l9,1;l10,0",
  },
  {
    label:
      "start 979, saving both Spirit pushes for two points before the regular step",
    fen: "2 2 b 0 0 0 0 1 10 d0xxxmn05e0xn03/n11/n05s0xn02xxmn02/n02y0xn01a0xn01xxmn04/n05xxmn05/xxQn04D0xn05/n04A0xxxMxxMn04/n03xxMxxMn03Y0xn02/n07S0xxxMn02/n02E0xn08/n11 5",
    win: "l2,5;l3,5 l3,5;l4,6 l4,6;l5,6 l5,6;l6,7 l6,7;l8,8;l9,9 l6,7;l7,7 l7,7;l9,9;l10,10 l0,1;l0,0",
  },
  {
    label: "start 413, trading a one-point load for two points with two Spirit boosts",
    fen: "3 3 b 0 0 0 0 1 16 n03y0xn07/n04s0xn06/n04a0xn06/n02E0xd0mn07/n03xxmn01xxmn05/n02xxMn01e0xn06/n11/n06xxMn02xxmn01/n05Y0xn01S0xn03/n06D0xn04/n04A1xn06",
    win: "l1,4;l3,3;l4,3 l4,3;l5,2 l5,2;l4,2 l4,2;l3,1 l3,1;l2,2 l1,4;l2,2;l1,1 l1,1;l0,0",
  },
  {
    label:
      "start 547, clearing the pickup route with the Mystic before leaving the pool",
    fen: "3 4 b 0 0 0 0 0 22 d0xn03s1xn06/n01E0xn09/n02xxmn08/n11/n03y0xa0xn06/n11/n05xxMY0xn04/n06S0xn04/n08xxMxxMn01/n01xxMn01A0xn07/n05D0xn04e0x",
    win: "l4,3;l3,3 l3,3;l1,1 l0,0;l1,1 l1,1;l2,2 l2,2;l1,1 l1,1;l0,0",
  },
  {
    label: "start 603, moving mana aside and boosting a two-point load through the gap",
    fen: "3 3 b 0 0 0 0 1 12 n03y0xs0xn06/n11/n02D0xE0xn07/n06a0xxxmn03/n03xxmn01d0mxxMn04/n04A0xn05e0x/n04S0xn06/n04xxMn01xxMn04/n02xxMn08/n08Y0xn02/n11",
    win: "l4,5;l4,6 l0,4;l1,5 l1,5;l3,7;l2,6 l4,6;l3,7 l1,5;l3,7;l2,8 l2,8;l1,9 l1,9;l0,10",
  },
  {
    label: "start 647, setting up two one-point scores with the Spirit and Drainer",
    fen: "3 2 w 0 0 0 1 0 11 n03y0xn03e0xn03/n02xxmn08/n07s0xn03/n02xxmn08/n04a0xn02xxmn03/n02d0xn07Y0x/n01A0xn01xxMn01xxMn01xxMn03/n02D0xn08/n02xxMn08/n03E0xn02S0xn04/n11",
    win: "l9,6;l8,5 l8,5;l8,4 l8,4;l6,3;l7,2 l7,2;l8,1 l8,1;l9,0 l9,0;l10,0 l8,4;l8,2;l9,1 l9,1;l10,0",
  },
  {
    label:
      "start 1346, clearing the pool with the Demon when a Mystic detour costs too much",
    fen: "2 4 b 0 0 0 0 0 28 n02s0xn03a0xn03Y0x/n04E0xn06/n02xxMn08/n11/n11/n03e0xn03D0mn03/n04y0xn06/n06xxMn04/n02xxUn08/n01d0Mn03S0xn05/A0xn10",
    win: "l5,3;l6,2 l6,2;l7,1 l7,1;l8,0 l8,0;l10,0 l10,0;l10,1 l9,1;l10,0",
  },
  {
    label:
      "opening 71, pushing the blocker without diverting the carrier to the firing square",
    fen: "4 4 w 0 0 1 0 0 39 n11/n11/n06s0xn04/n04a0xd0xn05/n07E0xn03/n07xxMn02xxM/n11/n11/n08xxMn02/n06S0xe0xD0mn02/n04A1xn02Y0xn02y0x 3",
    win: "l9,6;l8,7 l9,8;l9,9 l8,7;l9,8 l9,8;l10,10;l9,10 l9,9;l10,10",
  },
  {
    label: "start 1448, keeping a two-point load when the regular step is blocked",
    fen: "3 3 b 0 0 0 0 0 28 n09xxmY0x/s0xn08xxmn01/n01xxmy0xn08/n03xxmn07/n05a0xd0Mn04/n02e0xn01D0xn06/n04A0xS0xn05/n11/n01xxMn09/n11/n03E1xn07",
    win: "l4,6;l3,5 l3,5;l2,4 l2,4;l1,3 l1,3;l0,2 l1,0;l0,2;l1,1 l1,1;l0,0",
  },
  {
    label: "opening 50, boosting onto supermana and saving a push for the return",
    fen: "2 2 w 0 0 1 1 0 23 n11/n04Y0xn05xxm/n05d0xn02xxmn02/n11/n03s0xa0xn06/n04xxmn06/y0xn03xxUn06/n02E0xA0xn01D0Me0xn04/n02xxMn08/n06S0xn02xxMn01/n11 2",
    win: "l9,6;l7,5;l6,4 l6,4;l7,4 l9,6;l7,4;l8,3 l8,3;l9,2 l9,2;l9,1 l9,1;l10,0 l9,9;l10,10",
  },
  {
    label: "walking into range for three Spirit pushes and the last regular point",
    fen: THREE_PUSH_FINISH_FEN,
    win: threePushWin,
  },
  {
    label: "clearing the Mystic's firing square and scoring the dropped mana",
    fen: "4 2 w 0 0 0 0 0 31 n02xxmn02d0xa0xn04/n11/n08xxmn02/n11/n11/n06E0xn04/n04S0xn06/n05y0xn01A0xn03/n07s0xxxmn02/n08xxMn01D0M/n07Y0xxxMn01e0x",
    win: "l9,10;l9,9 l9,9;l8,8 l8,8;l8,9 l10,7;l9,7 l9,7;l8,8 l8,8;l10,10 l9,9;l10,10",
  },
  {
    label: "start 68 after the Mystic moves, reaching the pickup before both boosts",
    fen: "3 2 w 0 0 1 1 0 13 n07e0xn03/n01y0xxxmn08/n06xxmn04/n05s0xa0xn04/n05xxmn05/n04xxMn06/n03xxMn04S0xn02/n03A0xxxMn03Y0xn02/n08xxmn02/n09d0Mn01/n03E0xn01D0xn05",
    win: "l10,5;l9,6 l9,6;l8,7 l8,7;l8,8 l6,8;l8,8;l8,9 l6,8;l8,9;l9,10 l9,10;l10,10",
  },
  {
    label: "start 1264, assisting loose mana before a one-point delivery",
    fen: "3 0 w 0 0 0 0 0 17 n05d1xn05/n08xxmn02/n04a0xn03xxmn02/n11/n04y0xs0xn05/n02Y0xn03e0xn01xxmn02/n01xxmn03xxUn01xxMn03/n03xxMA0xn06/n02E0xD0Mn07/n02xxMn08/n06S0xn04",
    win: "l10,6;l9,5 l9,5;l8,4 l8,4;l9,2;l9,1 l8,3;l9,2 l9,2;l10,1 l10,1;l10,0 l9,1;l10,0",
  },
  {
    label: "splitting two Spirit actions between opposite delivery routes",
    fen: "3 1 w 0 0 0 1 0 17 d0xn05a1xn04/n11/n02xxmn01s0xxxmn04e0x/n07xxUn03/n03xxmy0xn06/n11/n05xxMn05/n03xxMn07/n02xxMn02A0xD0Mn04/n11/n03E0xn02S0xY1xn03",
    win: "l10,6;l9,5 l9,5;l9,4 l9,4;l8,2;l9,1 l9,4;l8,6;l9,7 l9,7;l10,8 l10,8;l10,9 l10,9;l10,10 l9,1;l10,0",
  },
  {
    label: "passing a two-point pickup twice before the carrier swaps mana",
    fen: "2 0 w 0 0 0 1 0 11 n07e0xn03/n11/n02xxmn08/n03y0xn07/n04xxmxxma0xn04/n05d0Un01S0xn03/n02xxMn02s0xxxMn01xxmn02/n03xxMn07/n04xxMn01A0xn01D0Mn02/n07Y0xn03/n03E0xn07 3",
    win: "l5,7;l5,6 l5,6;l6,8;l7,8 l5,6;l7,8;l8,9 l8,8;l9,9 l9,9;l8,9 l8,9;l9,10 l9,10;l10,10 l9,9;l10,10",
  },
  {
    label: "lining up three consecutive pushes from one Spirit square",
    fen: "0 3 b 0 0 0 0 2 14 n03y0xn02a0xn04/n03s0xn07/n11/n06xxmxxmn03/n03xxmn01E0xn05/n04A0xn06/n03xxMn01D0UxxMn04/n04xxMe0xn01Y0xn03/n07xxMxxmn02/n05S0xn05/n10d0x",
    win: "l1,3;l2,4 l2,4;l4,3;l3,2 l2,4;l3,2;l2,2 l10,10;l9,9 l9,9;l8,8 l8,8;l9,9 l9,9;l10,10 l2,4;l2,2;l1,1 l1,1;l0,0",
  },
  {
    label: "pushing into one pool three times before scoring at the opposite pool",
    fen: "1 0 b 0 0 1 0 2 10 n03y0xn03e0xn01xxmn01/n11/n06a0xn04/n04xxmn02d0Un03/n03xxmn01xxmn01xxmn01Y0xn01/n11/s0xn02xxMn01xxMn05/n08xxMn02/n03xxMn01D0xn05/n03A0xn07/n06S0xn01E0xn02",
    win: "l6,0;l7,1 l7,1;l8,3;l9,2 l7,1;l9,2;l9,1 l7,1;l9,1;l10,0 l3,7;l2,8 l2,8;l1,9 l1,9;l0,10 l0,9;l0,10",
  },
  {
    label: "start 1211, assisting loose mana before boosting the carrier",
    fen: "4 3 b 0 0 0 0 1 14 n02y0xn01s0xn06/n11/n06a0xn01xxmn02/n06d0mn04/n03xxmn07/n06xxMn03e0x/n05A0xn01xxMY0xn02/n05S0xn05/n11/n02xxMn08/D0xn02E0xn07",
    win: "l0,4;l1,5 l1,5;l1,6 l1,6;l2,8;l1,9 l3,6;l2,7 l2,7;l1,8 l1,6;l1,8;l0,9 l0,9;l0,10 l1,9;l0,10",
  },
  {
    label: "start 1110, pushing a blocker off the only timely Spirit approach",
    fen: "3 3 w 0 0 0 1 1 15 n06a1xn04/n09xxmn01/n04s0xn02xxmn03/n07xxmn03/n03xxmy0xn06/n06xxMn01e0xn02/n07Y0xn03/n05A0xn01xxMn03/n02xxMn01S0xn02d0xn03/n11/D0xn02E0xn07",
    win: "l8,4;l7,4 l7,4;l5,6;l4,6 l7,4;l6,5 l6,5;l5,6 l5,6;l4,7 l4,7;l3,8 l3,8;l1,9;l0,10",
  },
  {
    label: "start 1211, passing two-point mana twice before delivering it",
    fen: "3 3 b 0 0 0 1 1 12 n11/n03s0xn02a0xn01d0xn02/n02y0xn05xxmn02/n11/n05xxMn01xxmn03/n04xxmn05e0x/n03xxMA0xn06/n07xxMn03/n02xxMn02S0xY0xn04/n02E0xn08/n05D1xn05",
    win: "l1,8;l2,7 l1,3;l2,4 l2,4;l4,5;l3,6 l2,4;l3,6;l2,7 l2,7;l1,8 l1,8;l0,9 l0,9;l0,10",
  },
  {
    label: "start 1126, exchanging mana to set up the winning Spirit assist",
    fen: "4 3 w 0 0 0 0 0 13 n06a1xn04/n11/n03xxms0xn03xxme0xn01/n07xxmn01S0xn01/n11/n09Y0xn01/n01y0xn01xxMxxMn06/n11/n07D0Mn03/n05A0xn01xxMn03/n03E0xn06d0x",
    win: "l8,7;l8,8 l8,8;l9,7 l3,9;l4,8 l4,8;l5,7 l5,7;l6,6 l6,6;l8,8;l9,9 l9,9;l10,10",
  },
  {
    label: "rotated start 1126, bringing the dropped mana to the occupied pool",
    fen: "3 4 b 0 0 0 0 0 14 D0xn06e0xn03/n03xxmn01a0xn05/n03d0mn07/n11/n06xxmxxmn01Y0xn01/n01y0xn09/n11/n01s0xn01xxMn07/n01E0xxxMn03S0xxxMn03/n11/n04A1xn06",
    win: "l2,3;l2,2 l2,2;l1,3 l7,1;l6,2 l6,2;l5,3 l5,3;l4,4 l4,4;l2,2;l1,1 l1,1;l0,0",
  },
  {
    label: "rotated start 537, clearing the Spirit's approach to a carrier",
    fen: "2 4 b 0 0 0 0 0 28 n07e1xn02d0x/n09D0mn01/n04Y0xa0xn05/n04s0xxxmn02xxmn02/n05xxMn05/y0xn10/n11/n11/xxMn07S0xn02/n02xxMn08/n02E0xn01A1xn06",
    win: "l2,5;l2,6 l3,4;l2,5 l2,5;l1,6 l1,6;l2,7 l0,10;l0,9 l2,7;l1,9;l0,10",
  },
  {
    label: "rotated start 559, clearing an allied Mystic from a delivery route",
    fen: "3 3 w 0 0 0 0 0 21 n04s1xn06/n01xxmn06xxmn02/n06d0xn04/n07a0xn03/n11/n04xxmn03E0xn02/n05xxMn05/n04xxMy0xn01A0xn03/n08D0xxxMn01/n08Y0xxxMe0x/n06S1xn04",
    win: "l9,8;l10,8 l8,8;l8,9 l8,9;l9,8 l9,8;l10,9 l10,9;l10,10 l9,9;l10,10",
  },
  {
    label: "rotated start 279, pushing a pickup beside the carrier for an exchange",
    fen: "4 4 w 0 0 0 0 0 23 n04s1xn05e0x/n02xxmn04a0xn01xxmn01/n11/n11/n11/n01y0xn04S0xn04/n04xxMA0xn02Y0xn02/n04xxMn06/n11/n02D0Mn08/d0xn02E1xn07",
    win: "l5,6;l7,4;l8,3 l9,2;l8,3 l8,3;l8,2 l8,2;l9,1 l9,1;l9,2 l9,1;l10,0",
  },
  {
    label: "start 162, using two Spirit pushes to clear the route for supermana",
    fen: "2 1 b 0 0 0 0 1 18 n04s0xn01a1xn04/xxmxxmn01Y0xn07/n11/n06xxmn04/n02y0xn01d0Uxxmn05/n11/n11/n04xxMe0xn05/n11/n01xxME0xn02S0xD0xn01xxMn02/n04A1xn06",
    win: "l4,4;l3,3 l0,4;l1,4 l1,4;l2,3 l2,3;l1,1;l0,0 l3,3;l2,2 l2,2;l1,1 l2,3;l1,1;l0,0 l1,0;l0,0",
  },
  {
    label: "start 878, exchanging mana and lining up a Spirit boost",
    fen: "3 2 w 0 0 0 0 0 15 n11/xxmn10/n05e0xn05/n02E0xd0mn01xxmn05/n03xxma0xs0xS0xn04/y0xn02D0MA0xn05Y0x/n02xxMxxMn07/n11/n08xxMn02/n11/n11 2",
    win: "l5,3;l4,3 l4,3;l3,4 l4,6;l3,4;l2,3 l2,3;l1,2 l1,2;l0,1 l0,1;l0,0",
  },
  {
    label: "start 612, attacking the blocker on a return trip from the pool",
    fen: "3 3 b 0 0 0 0 0 14 d0xxxmn02s0xn06/n01Y0xn09/n02xxmy0xn07/n06xxmn04/n05a0xn05/n11/n05xxMA0xn04/n07D0Mn03/n02xxMn03e0xn04/n02xxME0xn07/n06S1xn04",
    win: "l2,3;l3,3 l3,3;l1,1 l0,0;l1,1 l1,1;l2,2 l2,2;l1,1 l1,1;l0,0 l0,1;l0,0",
  },
  {
    label: "start 112, throwing a carried bomb before a winning Spirit push",
    fen: "3 3 b 0 0 0 0 0 14 n03y0xn07/n11/n11/n03a0xd0mn01xxmn04/n02s0Bn08/n07xxmn01S0xe0x/n02xxmn03A0xn04/n04xxMn01Y0xn04/n11/n02xxMD0xn05xxMn01/E0xn10",
    win: "l4,2;l4,3 l4,3;l5,4 l5,4;l6,5 l6,5;l6,6 l6,5;l6,6 l6,6;l7,7 l7,7;l9,9;l10,10",
  },
  {
    label: "start 888, leaving a pool to receive mana and bring it back",
    fen: "1 4 b 0 0 0 0 0 16 d0xn05a0xe0xn03/n02D0mn03s0xn04/n03xxmn07/n05xxmn02Y0xn02/n04E0xn06/n04y0xn06/n05xxMn05/n03A0xn01S0xn05/n02xxMxxMn04xxMn02/n11/n11",
    win: "l0,0;l1,1 l1,1;l2,2 l1,6;l1,5 l1,5;l2,3;l2,2 l2,2;l1,1 l1,1;l0,0",
  },
  {
    label: "start 287, reserving two pushes for the pool opposite the delivery",
    fen: "3 1 w 0 0 0 1 0 9 n07e0xn03/n01d0xn01s0xn07/n01xxmy0xn04a0xn03/n06xxmn04/n05xxmn05/A0xn09xxQ/n03xxMn01xxMn02xxmn02/n08xxMn02/n03xxMn07/n06S0xn04/n03E0xn01D0xn01Y0xn03",
    win: "l9,6;l7,8;l8,8 l10,5;l9,4 l9,4;l8,3 l8,3;l8,2 l8,2;l9,1 l9,1;l10,0 l9,6;l8,8;l9,9 l9,9;l10,10",
  },
  {
    label: "start 292, attacking the carrier and collecting a potion for the assist",
    fen: "4 2 w 0 0 0 0 0 15 n06a0xn01e0xn02/n11/n04s0xn06/n06xxmn04/n03xxmn01xxmn05/xxQn03xxMn06/n04A0xn01Y0xn04/n06xxMy0xn03/n02d0Mn08/n02E0xn03S0xn04/n05D0xn05",
    win: "l9,2;l10,2 l10,2;l8,2;l7,1 l7,1;l6,0 l6,0;l5,0;mp l9,6;l8,5 l8,5;l7,4 l7,4;l8,2;l9,1 l9,1;l10,0",
  },
  {
    label:
      "start 321, saving the boost for a two-point carrier six steps from the pool",
    fen: "3 4 w 0 0 0 0 0 19 n02s0xn02d1xa0xn04/n02xxmn03e0xn04/n11/n08xxmn02/n11/n11/n04D0mxxMn05/n03y0xA0xn06/n06Y0xn01xxMn02/n02xxMn03S0xn04/E0xn10",
    win: "l6,4;l7,5 l9,6;l7,5;l7,6 l7,6;l8,7 l8,7;l9,8 l9,8;l9,9 l9,9;l10,10",
  },
  {
    label: "start 422, swapping twice to leave the regular step next to the pool",
    fen: "2 2 w 0 0 0 0 0 17 n11/n08xxmn02/n02xxmxxmn01e0xn05/n04xxmn01S0xn04/n02y0xa0xn01s0xn05/n10Y0x/n06xxMn04/n03A0xn01xxMn01xxMn03/n02D0Un08/n02xxMn06d0xn01/n02E0xn08",
    win: "l8,2;l9,1 l9,1;l9,2 l9,2;l10,1 l10,1;l9,1 l9,1;l10,0 l10,1;l10,0",
  },
  {
    label: "start 495, swapping mana to reach a Spirit boost on a blocked route",
    fen: "3 2 w 0 0 0 0 0 19 d0xn02y1xn07/n07xxmxxmn02/n09xxmn01/n03a0xn03e0xn03/n05E0xn05/D0mn10/n05S0xn05/n06xxMn04/n03xxMxxMn06/s0xxxMn01A0xn07/n07Y0xn03",
    win: "l5,0;l6,1 l6,1;l7,2 l7,2;l8,3 l6,5;l8,3;l9,2 l9,2;l10,1 l10,1;l10,0 l9,1;l10,0",
  },
  {
    label: "start 502, splitting the two Spirit actions between opposite pools",
    fen: "3 3 b 0 0 0 0 1 16 n04s0xd0xa0xn04/n11/n02xxmn04xxmn03/n11/n02y0xxxmE0xxxmn05/n11/n11/n03xxMn07/n08Y0xn02/n01xxMxxMn02S0xn05/e0xn03A1xn05D0x",
    win: "l0,4;l1,4 l1,4;l2,2;l1,1 l0,5;l1,6 l1,4;l1,6;l2,7 l2,7;l1,8 l1,8;l0,9 l0,9;l0,10 l1,1;l0,0",
  },
  {
    label: "start 521, pushing a guarded Mystic off the scoring pool",
    fen: "4 3 w 0 0 0 0 0 25 n08xxmn02/n08d0xn02/n11/n11/n05xxme0xn04/n03Y0xE0xn01s0xn04/n04A0xn01S0xn04/n03D0Mn07/n11/a0xxxMxxMn08/y0xn10",
    win: "l5,3;l4,4 l6,6;l6,5 l6,5;l7,4 l7,4;l8,3 l8,3;l8,2 l8,2;l10,0;l10,1 l9,1;l10,0",
  },
  {
    label: "start 540, moving past the firing square before the Mystic attacks",
    fen: "2 4 b 0 0 0 0 0 16 E0xn06e0xn03/n11/n01xxmn04s0xn04/n01y0xD0mn08/n03d0Mn01a0xn05/n07xxmn01Y0xn01/n02S0xn01A0xn06/n05xxMn02xxMn02/n11/n11/n11",
    win: "l4,3;l3,3 l3,3;l2,2 l2,2;l1,1 l3,1;l2,2 l2,2;l0,0 l1,1;l0,0",
  },
  {
    label: "start 604, moving the Demon off the only short route",
    fen: "4 3 w 0 0 0 0 0 17 n05d1xn05/n03y0xn01s0xn05/n03E0xD0Mn03xxmn02/n02A0xa0xxxmn06/n11/n11/n03xxmn01xxMn05/n05S0xxxMn04/n07Y0xn03/n08e0xn02/n11",
    win: "l2,3;l2,2 l2,4;l2,3 l2,3;l1,2 l1,2;l1,1 l1,1;l0,0",
  },
  {
    label: "start 611, attacking to open a one-step detour",
    fen: "3 3 w 0 0 0 0 0 17 n06a1xn04/n03xxmn07/n11/n03y0xxxmn01s0xe0xn03/E0xn05D0mA0xn03/n04Y0xn06/n04d0xn01xxMn04/n03xxMn02xxMn04/n11/n08xxMn02/n06S0xn04",
    win: "l5,4;l3,6 l4,6;l3,6 l3,6;l2,7 l2,7;l1,8 l1,8;l1,9 l1,9;l0,10",
  },
  {
    label: "start 623, using a bomb before spending the Spirit action",
    fen: "0 3 b 0 0 0 0 0 10 n03y0xn01d1xa0xn04/n11/n02s0xn08/n03xxmn02xxmxxmn03/n05xxmn05/xxQn05xxMn03Y0x/n06A0xxxMn01e0xn01/n11/n02xxUn08/n01D0Mn03S0xn02xxMn02/E0xn10",
    win: "l2,2;l3,2 l3,2;l4,1 l4,1;l5,0;mb l5,0;l6,0 l6,0;l7,0 l7,0;l10,0 l7,0;l9,1;l10,0",
  },
  {
    label: "game 356, returning for a second delivery and scoring the regular step",
    fen: "2 1 b 0 0 0 1 0 14 n09d0Un01/n01xxmn02y0xn03xxmn02/n04s0xa0xn05/n11/n07xxmn01e0xn01/E0xn10/n11/n02xxMn02xxMS0xn01xxMn02/n03xxMn01A0xn05/n08xxMn02/D0xn06Y0xn03",
    win: "l0,9;l0,10 l0,10;l0,9 l0,9;l1,8 l1,8;l0,9 l0,9;l0,10 l1,1;l0,0",
  },
  {
    label: "start 30, leaving base to push the second mana twice",
    fen: "3 3 b 0 0 0 0 1 14 n04s0xn06/n06e0xn04/n03y0xd0mn06/n03xxmn01a0xn05/n05xxmn05/n01E0xn01xxMn03Y0xn03/n05xxMA0xxxMn03/n05S0xn05/n11/n02xxMn08/n05D1xn05",
    win: "l0,4;l1,4 l1,4;l3,3;l2,2 l2,4;l1,3 l1,3;l1,2 l1,2;l0,1 l0,1;l0,0 l1,4;l2,2;l1,1 l1,1;l0,0",
  },
  {
    label: "start 190, splitting three deliveries across both pools",
    fen: "2 1 w 0 0 0 1 0 17 n07e1xn03/n02xxmn01d0xa0xn03xxmn01/n11/n04y0xn01xxmn04/n05xxmn05/n02s0xn08/n05xxMn05/n03A0xn01Y0xn05/n02xxMD0Mn07/n08xxMxxMn01/n03E0xn02S0xn04",
    win: "l10,6;l9,7 l9,7;l9,9;l10,10 l8,3;l8,2 l8,2;l9,1 l9,1;l10,0 l9,7;l8,6 l8,6;l9,8;l9,9 l9,9;l10,10",
  },
  {
    label: "start 229, using the second push on a Drainer across the board",
    fen: "2 3 b 0 0 0 0 1 14 n03y0xs0xn02e0xn03/n02xxmn05xxmn02/n11/n07a0xn03/n05xxmd0mn04/E0xn02Y0xn02S0xn04/n05xxMn05/n03A0xxxMn06/n02xxMn08/n08xxMn02/n10D0x",
    win: "l0,4;l1,4 l1,4;l1,2;l0,1 l4,6;l3,6 l1,4;l3,6;l2,7 l2,7;l1,8 l1,8;l0,9 l0,9;l0,10 l0,1;l0,0",
  },
  {
    label:
      "start 353, scoring first with the Spirit and then twice at the opposite pool",
    fen: "2 1 w 0 0 0 0 0 17 n11/n03s0xn07/xxmn08xxmn01/n11/n04a0xn04xxmn01/n01y0xE0xn01xxmd0xxxMn01e0xn02/n03D0Mn01xxMn05/n11/n11/n01xxMn07xxMn01/n04A1xn01S0xY0xn03 4",
    win: "l10,6;l9,7 l9,7;l9,9;l10,10 l6,3;l7,2 l7,2;l8,1 l8,1;l9,0 l9,0;l10,0 l9,1;l10,0",
  },
  {
    label: "start 32, dislodging a Mystic before the carrier and regular step score",
    fen: "3 4 w 0 0 0 0 0 37 n06a1xn04/n01d0xn09/n11/n06Y0xxxmn03/n03E0xn07/n06s0xn04/n03e0xn07/n06A0xxxUn03/n08D0Mn02/n11/n06S0xn02xxMy0x 7",
    win: "l3,6;l2,5 l8,8;l9,9 l10,6;l9,7 l9,7;l8,8 l8,8;l10,10;l9,10 l9,9;l10,10 l10,9;l10,10",
  },
  {
    label: "start 44, delivering two points and clearing the opposite pool",
    fen: "2 0 w 0 0 0 0 2 13 n03y1xn07/n01xxmn06xxmn02/n04s0xn06/n06d0xa0xxxmn02/n03D0mE0xxxmn05/n11/n03xxMn01xxMn05/n06xxMn01S0xn02/n11/n02xxMn03Y0xn04/n04A0xn04xxMe0x",
    win: "l4,3;l3,3 l3,3;l2,2 l2,2;l1,1 l1,1;l0,0 l7,8;l8,8 l8,8;l10,10;l9,9 l10,9;l10,10",
  },
  {
    label: "start 87, exchanging mana for supermana and boosting the carrier",
    fen: "2 1 w 0 0 0 1 1 19 n08d0xn02/n07a0xxxmn02/n02xxmn05xxmn02/n04s0xn01E0xn04/n05xxmn05/n03y0xn07/n06xxUe0xn03/n04xxMn01D0MS0xn03/n11/n06Y0xn01xxMn02/n04A0xn06",
    win: "l7,7;l7,8 l7,8;l9,8;l10,9 l7,6;l6,6 l6,6;l7,7 l7,7;l8,8 l8,8;l9,9 l7,8;l9,9;l10,10 l10,9;l10,10",
  },
  {
    label: "start 44, saving a Spirit action while delivering along the diagonal",
    fen: "2 0 w 0 0 0 0 2 13 n03y1xn07/n01xxmn02s0xn03xxmn02/n08d0xn02/n07a0xxxmn02/n04D0mxxmn05/n03E0xn07/n03xxMn01xxMn05/n07xxMS0xn02/n02xxMn08/n11/n04A0xn02Y0xn01xxMe0x",
    win: "l4,4;l3,3 l3,3;l2,2 l2,2;l1,1 l1,1;l0,0 l7,8;l8,8 l8,8;l10,10;l9,9 l10,9;l10,10",
  },
  {
    label: "start 59, moving a Demon off the pickup route with an attack",
    fen: "2 4 b 0 0 0 0 0 12 n04s1xd0xn05/n03y0xn02e0xn01xxmn02/n11/n04a0xn01Y0xn04/n03xxmn01xxmn05/E0xn10/n04A0xn01xxMxxMn03/n11/n02xxMn01S0xn03D0xn02/n11/n11",
    win: "l1,6;l3,6 l0,5;l1,6 l1,6;l1,7 l1,7;l1,8 l1,8;l1,9 l1,9;l0,10",
  },
  {
    label: "start 184, vacating a pool for a Spirit push and a regular mana step",
    fen: "3 3 w 0 0 0 0 0 19 n03y0xn02a1xn04/n04s0xn06/n11/n08xxmn02/n05xxmn05/E0xn03xxMn06/n11/n03xxMn03e0xn03/n03S0xn05Y0xn01/n09d0Mn01/n04A1xn04xxMD0x",
    win: "l8,3;l7,4 l7,4;l6,5 l6,5;l7,6 l7,6;l8,7 l10,10;l9,10 l8,7;l9,9;l10,10 l10,9;l10,10",
  },
  {
    label: "start 242, clearing the Mystic's firing square to remove a pool blocker",
    fen: "4 0 w 0 0 0 0 0 27 n11/xxmn10/n10xxm/n07xxmn03/n05y0xn05/n01E0xn05s0xn03/n06xxmn02Y0xn01/n11/xxMn06d0UA0xn02/n07a0xxxMD0Mn01/n06S1xn03e0x",
    win: "l8,8;l8,9 l6,9;l7,8 l7,8;l8,8 l8,8;l10,10 l9,9;l10,10",
  },
  {
    label: "start 68, boosting the Drainer twice around an opposing carrier",
    fen: "3 2 w 0 0 0 1 0 13 n07e0xn03/n01y0xxxmn08/n06xxmn04/n05s0xa0xn04/n05xxmn05/n04xxMn06/n03xxMn04S0xn02/n03A0xxxMn04Y0xn01/n08xxmn02/n09d0Mn01/n03E0xn01D0xn05",
    win: "l7,9;l7,8 l10,5;l9,6 l9,6;l8,7 l8,7;l8,8 l6,8;l8,8;l8,9 l6,8;l8,9;l9,10 l9,10;l10,10",
  },
  {
    label: "start 254, using three pushes and a regular move to score five points",
    fen: "0 3 w 0 0 0 2 0 15 E0xxxmn04a1xn03d0x/n06e0xn01xxmn02/xxmn02y0xn07/n11/n04s0xn02xxmn03/n06S0xn04/n04A0xn03Y0xn02/n03xxMn02D0Mn04/n02xxMn08/n08xxMxxMn01/n11",
    win: "l0,0;l1,1 l5,6;l4,5 l4,5;l3,4 l3,4;l3,3 l3,3;l2,2 l2,2;l0,1;l0,0 l2,2;l2,0;l1,0 l2,2;l1,0;l0,0 l9,9;l10,10",
  },
  {
    label: "start 66, attacking a carrier after the Mystic's approach is blocked",
    fen: "2 3 b 0 0 0 0 0 14 n04s1xn01a0xn04/n11/n08xxmn02/n04xxmn06/n03Y0xn01xxmn05/n06e0xn04/n03xxMy0xn01xxUn04/n03xxMn01xxMn05/n11/n05A0xn03D0Mn01/n01E0xn04S0xn03d0x",
    win: "l5,6;l5,7 l5,7;l6,8 l6,8;l7,9 l7,9;l9,9;l8,8 l10,10;l9,9 l9,9;l10,10",
  },
  {
    label: "start 570, boosting the Drainer when the Demon blocks a mana push",
    fen: "3 4 b 0 0 0 0 0 16 n05d0xa0xe0xn03/n01E0xn09/n01s0xxxmn08/n11/n05xxmn01xxmn03/n11/y0xn02xxMn01xxMn05/n08Y0xS0xn01/n08xxMn02/n11/D0xn03A0xn06",
    win: "l0,5;l1,4 l1,4;l1,3 l1,3;l2,2 l2,2;l1,2 l1,2;l0,1 l2,1;l0,1;l0,0",
  },
  {
    label: "start 754, exchanging the carrier's mana while saving a second pool score",
    fen: "0 3 b 0 0 0 0 0 14 d0xn02y1xs0xn04xxmn01/n11/n02D0ma0xn07/n03xxUn07/n03A0xn01xxmn01xxmn03/n10e0x/n03xxMn01xxMn05/n04S0xn06/n06Y0xn04/n02xxME0xn04xxMn02/n11",
    win: "l0,4;l1,4 l1,4;l2,2;l3,3 l0,0;l1,1 l1,1;l2,2 l2,2;l1,1 l1,1;l0,0 l0,9;l0,10",
  },
  {
    label: "start 754, moving the Demon off the other pool during a delivery",
    fen: "2 3 b 0 0 0 0 0 14 d0xn08xxme0x/n11/n02xxmn01a0xn06/n11/n05xxmn05/n04A0xn01xxMxxUn03/n04y0xn06/n04S0xn06/n02xxMn01Y0xn02xxMs0xn02/n02xxMn01E0xn06/n05D1xn05",
    win: "l0,0;l1,1 l0,10;l1,9 l1,1;l2,2 l2,2;l1,1 l1,1;l0,0 l0,9;l0,10",
  },
  {
    label: "start 1037 after the Spirit pushes the Mystic",
    fen: "3 2 w 0 0 5 0 0 15 n07e0xn02d0x/n02xxmn04Y0xn03/n01xxmy0xn07a0x/n05s0xD0mn02S0xn01/n05xxmA0xxxMn03/n11/n03xxMn01xxMn05/n11/n11/n02xxMn08/n03E0xn07",
    choices: "l3,9;l1,7;l1,6 l3,9;l1,7;l2,6",
    suffix: "l4,7;l5,6 " + guardedPoolSetup,
    win: guardedPoolWin,
  },
  {
    label: "start 1037 after White moves mana",
    fen: "3 2 w 1 0 5 0 0 15 n04s2xn02e0xn02d0x/n02xxmn04Y0xn03/n01xxmy0xn07a0x/n06D0mn02S0xn01/n05xxmA0xxxMn03/n11/n03xxMn01xxMn05/n11/n11/n02xxMn08/n03E0xn07",
    choices:
      "l6,3;l5,2 l6,3;l5,3 l6,3;l5,4 l6,3;l6,2 l6,3;l6,4 l6,3;l7,4 l6,5;l5,4 l6,5;l5,6 l6,5;l6,6 l6,5;l7,4 l6,5;l7,5 l6,5;l7,6 l9,2;l10,1 l9,2;l10,2",
    suffix: guardedPoolSetup,
    win: guardedPoolWin,
  },
  {
    label: "start 1037, pushing the guarded occupant with the last action",
    fen: "3 2 b 1 0 4 0 0 16 n04s1xn02e0xn02d0x/n02xxmy0xn03Y0xn01a0xn01/n01xxmn09/n06D0mn02S0xn01/n05xxmn05/n06xxMn04/n03xxMn01xxMn05/n11/n11/n02xxMn08/n03E0xA2xn06",
    choices: "l0,7;l1,6 l1,3;l0,2 l1,3;l0,3 l1,3;l1,4 l1,3;l2,2 l1,3;l2,3 l1,3;l2,4",
    suffix: "l1,2;l0,1",
    win: guardedPoolWin,
  },
  {
    label: "start 1037 after Black moves mana",
    fen: "3 2 b 1 0 5 0 0 16 n03y0xs1xn02e0xn02d0x/n02xxmn04Y0xn01a0xn01/n01xxmn09/n06D0mn02S0xn01/n05xxmn05/n06xxMn04/n03xxMn01xxMn05/n11/n11/n02xxMn08/n03E0xA2xn06",
    choices:
      "l1,2;l0,2 l1,2;l1,1 l1,2;l1,3 l1,2;l2,2 l1,2;l2,3 l2,1;l1,0 l2,1;l1,1 l2,1;l2,0 l2,1;l2,2 l2,1;l3,0 l2,1;l3,1 l2,1;l3,2 l4,5;l3,5 l4,5;l4,6",
    win: guardedPoolWin,
  },
  {
    label: "start 1024, clearing the diagonal for a winning carrier",
    fen: "3 3 w 0 0 0 0 0 19 n03y0xs1xn06/n02S0xn08/n02xxmn05xxmn02/n11/n02E0xn03a0xn04/n11/n04xxMA0xD0mn04/n02xxMn03d0Me0xxxMn02/n05Y0xn05/n11/n11",
    win: "l8,5;l9,5 l9,5;l7,7 l6,6;l7,7 l7,7;l8,8 l8,8;l9,9 l9,9;l10,10",
  },
  {
    label: "game 279, making room for the Demon to leave the pool",
    fen: "4 2 b 1 0 5 0 0 18 n06a0xn04/n11/n11/n02xxmn08/n05xxmn01xxmn03/n11/n03s0xn07/n06y0xn04/n11/e0xA0xn01xxMS0xxxMn05/E0xd0Mn05Y1xn02D0x",
    choices: finalManaMoves279,
    win: "l9,1;l8,2 l9,4;l8,3 l10,0;l9,1 l8,3;l10,1;l10,0",
  },
  {
    label: "game 279 with the Angel at 8,0, clearing the opposing Spirit",
    fen: "4 2 b 1 0 5 0 0 18 n06a0xn04/n11/n11/n02xxmn08/n05xxmn01xxmn03/n11/n05d0xn05/n06y0xn04/A0xn10/e0xs0xn01xxMS0xxxMn05/E0xxxMn05Y1xn02D0x",
    choices: finalManaMoves279,
    win: "l9,4;l8,3 l8,3;l9,1;l8,1 l10,0;l9,1 l10,1;l10,0",
  },
  {
    ...clearSpirit,
    label: "game 279 with the Angel at 8,1, clearing the opposing Spirit",
    fen: "4 2 b 1 0 5 0 0 18 n06a0xn04/n11/n11/n02xxmn08/n05xxmn01xxmn03/n11/n05d0xn05/n06y0xn04/n01A0xn09/e0xs0xn01xxMS0xxxMn05/E0xxxMn05Y1xn02D0x",
  },
  {
    ...clearSpirit,
    label: "game 279 with the Angel at 8,2, clearing the opposing Spirit",
    fen: "4 2 b 1 0 5 0 0 18 n06a0xn04/n11/n11/n02xxmn08/n05xxmn01xxmn03/n11/n05d0xn05/n06y0xn04/n02A0xn08/e0xs0xn01xxMS0xxxMn05/E0xxxMn05Y1xn02D0x",
  },
  {
    ...clearSpirit,
    label: "game 279 with the Angel at 9,2, clearing the opposing Spirit",
    fen: "4 2 b 1 0 5 0 0 18 n06a0xn04/n11/n11/n02xxmn08/n05xxmn01xxmn03/n11/n05d0xn05/n06y0xn04/n11/e0xs0xA0xxxMS0xxxMn05/E0xxxMn05Y1xn02D0x",
  },
  {
    ...clearSpirit,
    label: "game 279 with the Angel at 10,2, clearing the opposing Spirit",
    fen: "4 2 b 1 0 5 0 0 18 n06a0xn04/n11/n11/n02xxmn08/n05xxmn01xxmn03/n11/n05d0xn05/n06y0xn04/n11/e0xs0xn01xxMS0xxxMn05/E0xxxMA0xn04Y1xn02D0x",
  },
  {
    label: "game 998, switching pools for the Spirit's two pushes",
    fen: "3 3 w 0 0 0 1 0 13 n03y0xn02a0xn04/n05s0xn05/n07xxmd0xn02/n05xxmn02xxmn02/n11/n11/n03xxMn01xxMn05/n08xxMn02/n04E0xA0xS0xn04/n02xxMn06e0xn01/n01D0xn05Y0xn03",
    win: "l10,1;l9,2 l9,2;l9,1 l9,1;l10,0 l8,6;l7,8;l8,9 l8,6;l7,7 l7,7;l8,9;l9,10 l9,10;l10,10",
  },
  {
    label: "game 212, walking the first point home before using both pushes",
    fen: "3 3 w 1 0 3 1 1 19 E0xn06e1xn03/n03s0xn07/n02xxmd0ma0xn06/n06xxmn04/n11/n06xxmS0xn03/n05Y0xn01xxMn03/n02y0xn01xxMn01A0xn04/n11/n02xxMn02D0xn05/n11",
    choices: "l0,0;l0,1",
    suffix: "l0,1;l1,1 l5,7;l7,6;l8,5 l6,7;l7,7",
    win: "l2,3;l1,2 l1,2;l0,1 l0,1;l0,0 l1,3;l0,2 l0,2;l2,2;l2,1 l0,2;l2,1;l1,0 l1,0;l0,0",
  },
  {
    label: "game 212, scoring twice after rotation and color exchange",
    fen: "3 3 w 0 0 0 1 0 21 n11/n05d0xn02xxmn02/n05a0xn05/n03xxmn02xxmn01Y0xn02/n05y0xn05/n03s0xxxMn06/n11/n04xxMn06/n06A0xD0MxxMn02/n07S0xn01e0xn01/n03E0xn07",
    win: "l8,7;l9,8 l9,8;l10,9 l10,9;l10,10 l9,7;l10,8 l10,8;l8,8;l8,9 l10,8;l8,9;l9,10 l9,10;l10,10",
  },
  {
    label: "start 1039, using the Spirit to score across the board",
    fen: "4 3 w 0 0 0 0 0 19 d0xn10/n02xxmn06e0xn01/n01xxmn06xxmn02/n05S0xn01xxMn03/n05a0xs0xn04/n01E0xy0xY0xxxMn01A0xn04/n11/n11/n09xxMn01/n11/D0xn10",
    win: "l3,5;l3,6 l3,6;l4,7 l4,7;l5,7 l5,7;l6,7 l6,7;l8,9;l9,9 l9,9;l10,10",
  },
  {
    label: "start 1048, reserving a boost for the winning carrier",
    fen: "3 2 w 0 0 0 0 0 13 n10e0x/n09xxmn01/n02y0xd0xn03xxmn03/n03s0xn04a0xn02/n01xxmn02A0xn01D0mn04/xxQn09xxQ/n03xxMn01xxMn05/n07xxMn03/n01E0xxxMn08/n06S0xY0xn03/n11",
    win: "l4,6;l5,6 l5,6;l6,7 l6,7;l7,8 l7,8;l8,8 l9,6;l8,8;l9,9 l9,9;l10,10",
  },
  {
    ...cornerExchange,
    label: "start 1073, reaching supermana around a Spirit block",
    choices: "l4,6;l3,6",
    suffix: "l3,6;l3,7 l9,8;l10,9",
  },
  {
    ...cornerExchange,
    label: "start 1073, reaching supermana after an Angel step",
    choices: "l6,7;l5,6",
    suffix: "l4,6;l3,7 l8,8;l9,9",
  },
  {
    ...cornerExchange,
    label: "start 1073, reaching supermana after a score at the other pool",
    choices: "l10,0;l9,0",
    suffix: "l4,6;l3,7 l10,1;l10,0",
  },
  {
    label: "game 1156, dropping mana next to the pool after 130 plies",
    fen: "2 2 w 1 0 4 0 0 19 n05d2xa0xe1xn01xxmn01/n06E0xn04/n11/n02s0xn01xxmn06/n07xxmn03/y0xn03xxMn06/n03A0xn02xxMn04/n02Y0xn08/n01D0MxxUn08/n11/n06S0xn04",
    choices:
      "l1,6;l1,7 l7,2;l6,1 l7,2;l7,3 l1,6;l2,5 l7,2;l6,2 l7,2;l8,3 l1,6;l2,6 l7,2;l7,1",
    suffix:
      "l5,4;l6,4 l5,0;l4,1 l4,1;l6,3 l0,6;l1,5 l1,5;l2,4 l2,4;l3,3 l3,2;l4,3 l0,9;l0,10",
    win: "l8,1;l9,1 l9,1;l8,2 l8,2;l8,1 l8,1;l9,0 l9,0;l10,0 l9,1;l10,0",
  },
  {
    label: "start 1446, moving the Angel off the route after 60 plies",
    fen: "4 1 b 0 0 3 0 0 14 n11/n05s0xn02xxmn02/n08xxmn02/n04xxmn06/n03xxmn07/n01y0xn02a0xn01Y0xn04/n01E0xn05xxMn01e0xn01/n07xxMn03/n08A0xn02/n01d0Mn07D0xn01/n06S1xn04",
    choices: "l9,1;l8,2 l9,1;l8,0 l9,1;l10,2 l9,1;l8,1 l9,1;l9,2",
    suffix: "l1,5;l2,6 l2,6;l2,8;l1,9 l1,9;l0,10",
    win: "l10,6;l9,7 l8,8;l8,9 l9,7;l7,7;l8,8 l9,9;l8,8 l8,8;l9,9 l9,9;l10,10",
  },
  {
    label:
      "start 1446, moving the Angel off the route after 60 plies and a Spirit step",
    fen: "4 1 b 0 0 3 0 0 14 n11/n05s0xn02xxmn02/n08xxmn02/n04xxmn06/n03xxmn07/n01y0xn02a0xn01Y0xn04/n01E0xn05xxMn01e0xn01/n07xxMn03/n08A0xn02/n01d0Mn07D0xn01/n06S1xn04",
    choices: "l9,1;l9,2 l9,1;l8,2 l9,1;l8,0 l9,1;l10,2",
    suffix: "l1,5;l2,6 l2,6;l2,8;l1,9 l1,9;l0,10 l10,6;l9,7",
    win: "l8,8;l8,9 l9,7;l7,7;l8,8 l9,9;l8,8 l8,8;l9,9 l9,9;l10,10",
  },
  {
    label: "start 1446, moving the Angel off the route after 51 plies",
    fen: "3 1 w 0 0 0 0 0 13 n11/n05s0xn02xxmn02/n08xxmn02/n04xxmn06/n03xxmn07/E0xy0xn02a0xn01Y0xn04/n04d0Mn02xxMn01e0xn01/n06xxMn04/n08A0xn02/n08xxMD0xn01/n06S1xn04",
    choices: "l5,6;l4,7 l5,6;l6,6 l5,0;l4,0 l5,6;l4,5 l5,6;l5,7 l5,0;l4,1 l5,6;l4,6",
    suffix:
      "l9,9;l9,8 l9,8;l9,9 l9,9;l10,10 l10,10;l9,9 l7,6;l7,7 l6,4;l7,3 l7,3;l8,2 l8,2;l9,1 l9,1;l10,0 l1,5;l2,6 l2,6;l2,8;l1,9 l1,9;l0,10",
    win: "l10,6;l9,7 l8,8;l8,9 l9,7;l7,7;l8,8 l9,9;l8,8 l8,8;l9,9 l9,9;l10,10",
  },
  {
    label: "start 1036, exchanging two-point mana after 167 plies",
    fen: "1 2 b 1 0 3 0 0 26 n11/n08xxmn02/n08xxmxxmn01/n03s0xn02d0xn01D0Un02/n05a0xn05/n09Y0xn01/y0xn10/E0xn01xxMn08/n02xxMn02S0xn02xxMn02/n08xxMn02/n02e0xn01A1xn06",
    choices:
      "l10,2;l9,1 l10,2;l9,2 l10,2;l9,3 l10,2;l10,1 l3,6;l2,6 l3,6;l2,7 l3,6;l3,7 l3,6;l4,7 l4,5;l3,4 l4,5;l3,5 l4,5;l4,4 l4,5;l4,6 l4,5;l5,4 l4,5;l5,6 l3,3;l2,2 l3,3;l2,3 l3,3;l2,4 l3,3;l3,2 l3,3;l3,4 l3,3;l4,2 l3,3;l4,3 l3,3;l4,4",
    suffix: "l6,0;l5,0 l1,8;l0,9",
    win: "l3,8;l2,8 l2,8;l1,9 l1,9;l0,10 l0,10;l0,9 l0,9;l0,10",
  },
  {
    label: "start 1036, exchanging two-point mana after 166 plies",
    fen: "1 2 b 1 0 2 0 0 26 n11/n08xxmn02/n08xxmxxmn01/n03s0xa0xn01d0xn01D0Un02/n11/n09Y0xn01/y0xn10/E0xn01xxMn08/n02xxMn02S0xn02xxMn02/n08xxMn02/n02e0xn01A1xn06",
    choices:
      "l10,2;l9,1 l10,2;l9,2 l10,2;l9,3 l10,2;l10,1 l3,4;l2,3 l3,4;l2,4 l3,4;l2,5 l3,4;l3,5 l3,4;l4,3 l3,4;l4,4 l3,3;l2,2 l3,3;l2,3 l3,3;l2,4 l3,3;l3,2 l3,3;l4,2 l3,3;l4,3 l3,3;l4,4",
    suffix: "l3,6;l4,6 l6,0;l5,0 l1,8;l0,9",
    win: "l3,8;l2,8 l2,8;l1,9 l1,9;l0,10 l0,10;l0,9 l0,9;l0,10",
  },
  {
    label: "start 1036, exchanging two-point mana after 162 plies",
    fen: "1 2 w 1 0 5 0 0 25 n05d1xn05/n08xxmn02/n08xxmxxmn01/n03s0xa0xn03D0Un02/n11/n09Y0xn01/y0xn02xxMn07/E0xn10/n02xxMn02S0xn02xxMn02/n08xxMn02/n02e0xn01A1xn06",
    choices:
      "l6,3;l5,2 l6,3;l5,3 l6,3;l5,4 l6,3;l6,2 l6,3;l6,4 l6,3;l7,3 l6,3;l7,4 l8,2;l7,1 l8,2;l7,2 l8,2;l7,3 l8,2;l8,1 l8,2;l9,1 l8,2;l9,2 l8,8;l7,8 l8,8;l7,9 l8,8;l8,7 l8,8;l8,9 l8,8;l9,9 l9,8;l8,7 l9,8;l8,9 l9,8;l9,9 l9,8;l10,8 l9,8;l10,9 l8,2;l8,3 l8,8;l7,7 l8,8;l9,7 l9,8;l9,7",
    suffix:
      "l0,5;l1,6 l1,6;l2,5 l3,3;l2,5;l3,6 l3,4;l4,5 l3,6;l4,6 l6,0;l5,0 l1,8;l0,9",
    win: "l3,8;l2,8 l2,8;l1,9 l1,9;l0,10 l0,10;l0,9 l0,9;l0,10",
  },
  {
    label: "start 1036, exchanging two-point mana after 160 plies",
    fen: "1 2 w 0 0 4 0 0 25 n05d1xn05/n08xxmn02/n08xxmxxmn01/n03s0xa0xn02D0Un03/n11/n09Y0xn01/y0xn02xxMn07/E0xn10/n02xxMn02S0xn02xxMn02/n03e0xn04xxMn02/n04A1xn06",
    choices: "l8,5;l9,3;l8,3 l8,5;l9,3;l8,4 l8,5;l9,3;l9,2 l8,5;l9,3;l9,4",
    suffix:
      "l3,7;l3,8 l6,3;l7,2 l0,5;l1,6 l1,6;l2,5 l3,3;l2,5;l3,6 l3,4;l4,5 l3,6;l4,6 l6,0;l5,0 l1,8;l0,9",
    win: "l3,8;l2,8 l2,8;l1,9 l1,9;l0,10 l0,10;l0,9 l0,9;l0,10",
  },
  {
    label: "start 1504, bypassing two blockers after 49 plies",
    fen: "4 1 w 1 0 5 0 0 11 n03y0xn03e0xn03/n11/n02xxmn01s0xn06/n02xxmn07S0x/n04A0xa0xn05/xxQn04D0Un05/n03xxMn03xxMn03/n04xxMn06/n02E0xn04xxMn01d0Mn01/n07Y0xn03/n11",
    choices:
      "l6,7;l6,8 l7,4;l7,3 l7,4;l8,4 l6,7;l7,6 l7,4;l6,4 l7,4;l7,5 l7,4;l8,5 l6,3;l5,3 l7,4;l8,3",
    suffix:
      "l2,4;l2,2;l1,1 l8,9;l9,9 l9,9;l10,10 l4,5;l4,6 l0,7;l1,7 l1,7;l2,8 l3,2;l2,1",
    win: "l5,5;l5,6 l5,6;l4,7 l4,7;l3,8 l3,8;l2,9 l2,9;l1,9 l3,10;l1,9;l0,10",
  },
  {
    label: "start 1410, boosting the carrier before a swap after 98 plies",
    fen: "3 1 w 1 0 5 0 0 17 E0xxxmn03d2xa1xn04/n11/n08xxmn02/n02y0xn01Y0xn01xxmn04/n01s0xn01xxmn07/n03xxMn02A0xn03e0x/n05S0xn01xxMn03/n02xxMn08/n01xxMn09/n04D0xn06/n11",
    choices: "l7,2;l8,3",
    suffix:
      "l3,2;l2,2 l2,2;l0,0 l2,2;l3,3 l3,3;l2,2 l2,2;l2,3 l2,3;l2,2 l0,1;l0,0 l9,4;l8,3",
    win: "l6,5;l8,3;l8,2 l8,2;l9,1 l9,1;l8,1 l8,1;l9,0 l9,0;l10,0 l9,1;l10,0",
  },
  {
    label: "game 462, saving a second Spirit action after 98 plies",
    fen: "1 2 w 0 0 1 0 1 15 n03y0xn03e0xn03/n02xxmn08/n04d0Ma0xn05/n06s0xn04/n04E0xxxmn01xxmn03/n07S0xn01xxUn01/n07xxMn03/n04xxMn02D0xn01Y0xn01/n05xxMn05/n04A0xn06/n11",
    choices: "l5,7;l4,5;l3,4",
    suffix: "l7,7;l6,8 l6,8;l7,7 l7,7;l8,6 l8,6;l9,5 l7,4;l8,3",
    win: "l3,6;l2,4;l2,3 l2,3;l2,2 l2,2;l1,1 l1,1;l0,0 l3,6;l3,5 l3,5;l2,4 l2,4;l1,2;l0,1 l0,1;l0,0",
  },
  {
    label: "game 598, clearing a path for the Spirit",
    fen: "3 1 w 0 0 0 1 0 15 n06a0xn04/n01d0mxxmn08/n04s0xn06/n05xxmn01xxmn03/n11/E0xn05e0xn04/n03xxMy0xxxMY0xn04/n06S0xn04/n04A0xxxMn02xxMn02/n11/D0xn10",
    win: "l7,6;l6,4;l7,3 l7,6;l7,5 l7,5;l6,4 l6,4;l5,3 l5,3;l4,2 l4,2;l3,1 l3,1;l1,1;l0,0",
  },
  {
    label: "game 1504, preserving the final push",
    fen: "3 2 b 0 0 1 0 2 12 n10d0x/n01xxmn04a0xn04/n11/n11/n05xxms0xxxmn03/y0xn10/n03xxMn01xxMn05/n07xxMn03/n06S0xA0xY0xn02/n06D0xn04/n03E0xn05xxMe0x",
    win: "l4,6;l5,7 l5,7;l6,8 l6,8;l7,9 l7,9;l8,10 l8,10;l10,10;l9,10 l8,10;l10,9;l10,10 l1,1;l0,0",
  },
  {
    label: "game 577, walking to a carried point",
    fen: "3 2 w 0 0 0 1 0 11 n11/n05a0xn05/n08d0mn02/n02xxmn08/n05xxmn01s0xn03/xxQn02y0xn06e0x/n02xxMn02xxMn01xxMn03/n05S0xn05/n05A0xn01xxMn03/n01D0xn09/n03E0xn03Y0xn03",
    win: "l7,5;l6,6 l6,6;l5,7 l5,7;l4,8 l4,8;l2,8;l1,9 l4,8;l3,9 l3,9;l1,9;l0,10",
  },
  {
    label: "game 156, clearing an alternate route",
    fen: "3 4 b 0 0 0 0 0 18 e0xD0xn09/n01S0xa0xn01s0xn06/n01E0xy0xn08/n02d0mn03xxmn04/n07xxmn03/n11/n07xxMn03/n06xxMn01Y0xn02/n04xxMn06/n11/n04A1xn06",
    win: "l0,0;l1,0 l2,2;l3,3 l3,2;l2,2 l3,3;l1,1 l2,2;l1,1 l1,1;l0,0",
  },
  {
    label: "start 1430, keeping the dropped mana in range",
    fen: "3 0 w 0 0 0 0 0 17 n11/n01xxmn06xxmn02/n02y0xn03s0xn04/n05xxmn01xxmn03/n11/E0xn05xxma0xn03/n07d0Mn03/n02D0MA0xn01xxMn01e0xn03/n01xxMn04Y0xn04/n07S0xn03/n11",
    win: "l7,2;l8,2 l8,2;l9,1 l9,1;l8,1 l8,1;l9,0 l9,0;l10,0 l9,1;l10,0",
  },
  {
    label: "start 1076, choosing the first of two pickups",
    fen: "2 3 b 0 0 0 0 0 18 n11/n08xxmd0xn01/n08xxmn02/n04xxma0xn05/n04s0xxxmn05/y0xn03A0xn06/n03xxMS0xn01D0xxxMn03/n06e0xn04/n01E0xn06Y0xn02/n02xxMn08/n11",
    win: "l1,9;l2,8 l2,8;l1,9 l1,9;l1,8 l1,8;l0,9 l0,9;l0,10 l1,9;l0,10",
  },
];

function load(fen: string) {
  const game = Game.fromFen(fen);
  if (!game) throw new Error("scoring fixture must parse");
  return game;
}

function play(game: Game, line: string) {
  for (const move of line.split(" ")) {
    expect(game.playFen(move).kind, move).toBe("complete");
  }
}

describe("same-turn scoring routes", () => {
  beforeAll(() => {
    vi.spyOn(performance, "now").mockReturnValue(0);
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it.each(routes)(
    "finishes $label",
    ({ fen, choices, suffix, win }) => {
      for (const first of choices?.split(" ") ?? [""]) {
        const control = load(fen);
        if (first) play(control, first);
        if (suffix) play(control, suffix);
        const start = control.toFen();
        const player = control.activeColor;
        const turn = control.turnNumber;
        play(control, win);
        expect(control.turnNumber).toBe(turn);
        expect(control.winner).toBe(player);

        for (const mode of ["fast", "normal", "pro"] as const) {
          const game = load(start);
          while (!game.winner && game.turnNumber === turn) {
            const before = game.toFen();
            const move = game.suggestMove(mode);
            if (!move) throw new Error(`missing ${mode} suggestion for ${before}`);
            expect(game.toFen()).toBe(before);
            const { inputs, inputFen, events } = move;
            const expected = { kind: "complete", inputFen, events };
            expect(game.preview(inputs)).toEqual(expected);
            expect(game.playFen(inputFen)).toEqual(expected);
          }
          expect(game.winner, mode + " " + start).toBe(player);
          expect(game.turnNumber).toBe(turn);
        }
      }
    },
    60_000,
  );
});
