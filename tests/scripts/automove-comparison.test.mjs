import { expect, it } from "vitest";

import { timingStats } from "../../scripts/automove-comparison.mjs";

it("averages the two middle times for even sample counts", () => {
  const samples = Array.from({ length: 20 }, (_, i) => 20 - i);
  expect(timingStats(samples)).toEqual({ mean: 10.5, median: 10.5, p95: 19, max: 20 });
  expect(samples[0]).toBe(20);
});

it("reports the middle time for odd sample counts", () => {
  expect(timingStats([5, 1, 12])).toEqual({ mean: 6, median: 5, p95: 12, max: 12 });
  expect(timingStats([7])).toEqual({ mean: 7, median: 7, p95: 7, max: 7 });
  expect(() => timingStats([])).toThrow();
});
