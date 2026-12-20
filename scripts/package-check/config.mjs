export const packageName = "mons-rules";
export const packageEntry = "./dist/mons-rules.js";
export const typesEntry = "./dist/entrypoints/mons-rules.d.ts";
export const rulesEntry = "./dist/rules.js";
export const rulesTypesEntry = "./dist/entrypoints/rules.d.ts";
export const publishedDistFiles = [
  "api/game.d.ts",
  "api/rules.d.ts",
  "api/types.d.ts",
  "api/winner.d.ts",
  "entrypoints/mons-rules.d.ts",
  "entrypoints/rules.d.ts",
  "mons-rules.js",
  "rules-core.js",
  "rules.js",
].sort();
export const expectedRuntimeExports = [
  "Color",
  "Consumable",
  "Game",
  "GameVariant",
  "Modifier",
  "MonKind",
  "resolveMatch",
].sort();
const sharedTypeExports = [
  "AvailableMoveCounts",
  "BoardItem",
  "GameEvent",
  "Input",
  "InputResolution",
  "Mana",
  "Mon",
  "Position",
  "Square",
].sort();
export const expectedTypeExports = {
  [typesEntry]: [...sharedTypeExports, "RulesGame"].sort(),
  [rulesTypesEntry]: sharedTypeExports,
};
