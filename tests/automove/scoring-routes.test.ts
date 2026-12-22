import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { Game } from "../../src/entrypoints/mons-rules.js";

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

const routes: ScoringRoute[] = [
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
