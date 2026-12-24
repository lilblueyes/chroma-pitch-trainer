 import test from "node:test";
 import assert from "node:assert/strict";
import { advance, coldDue, coldPasses, coldProgress, held, logCold, ORDER, LEVELS, COLD_STREAK } from "../src/lib/ladder.ts";
import { plan, resumeIndex } from "../src/lib/daily.ts";

const ladder = (overrides = {}) => ({
  stage: 1,
  level: 0,
  fails: 0,
  sinceSpot: 0,
  finalPasses: 0,
  log: [],
  cold: [],
  ...overrides,
});

test("level thresholds pass at the configured score and fail below it", () => {
  const state = ladder();
  assert.equal(advance(state, LEVELS[0].pass, 800).pass, true);
  assert.equal(state.level, 1);
  const failed = ladder();
  assert.equal(advance(failed, LEVELS[0].pass - 0.01, 800).pass, false);
  assert.equal(failed.level, 0);
  assert.equal(failed.fails, 1);
});

test("a strong early score jumps to the first 90 percent level", () => {
  const state = ladder();
  assert.equal(advance(state, 0.9, 800).jumped, true);
  assert.equal(state.level, 5);
});

test("a pitch stays locked until the final level and two qualifying memory checks", () => {
  const state = ladder({ level: LEVELS.length - 1 });
  const result = advance(state, 0.95, 800);
  assert.equal(result.held, true);
  assert.equal(state.stage, 1);
  assert.equal(held(state), true);
  assert.deepEqual(logCold(state, "2026-01-01", 10, 12), { passes: 1 });
  assert.equal(coldPasses(state), 1);
  const opened = logCold(state, "2026-01-02", 10, 12);
  assert.deepEqual(opened, { passes: COLD_STREAK, opened: ORDER[1] });
  assert.equal(state.stage, 2);
  assert.equal(state.level, 0);
});

test("the memory hold survives pruning its attempt history", () => {
  const state = ladder({ level: LEVELS.length - 1 });
  advance(state, 0.9, 500);
  state.log = [];
  assert.equal(held(state), true);
  assert.equal(logCold(state, "2026-01-01", 10, 12).passes, 1);
  assert.equal(logCold(state, "2026-01-02", 10, 12).opened, ORDER[1]);
});

test("the ladder memory message progress reflects consecutive qualifying checks", () => {
  const state = ladder({ cold: [{ day: "2026-01-01", s: 1, c: 10, n: 12 }] });
  assert.equal(coldProgress(state), 1);
  logCold(state, "2026-01-02", 10, 12);
  assert.equal(coldProgress(state), COLD_STREAK);
});

test("a failed memory check resets the consecutive pass count", () => {
  const state = ladder({ cold: [{ day: "2026-01-01", s: 1, c: 10, n: 12 }] });
  logCold(state, "2026-01-02", 9, 12);
  assert.equal(coldPasses(state), 0);
  logCold(state, "2026-01-03", 10, 12);
  assert.equal(coldPasses(state), 1);
});

test("a day can replace its check without counting it twice", () => {
  const state = ladder();
  logCold(state, "2026-01-01", 10, 12);
  logCold(state, "2026-01-01", 11, 12);
  assert.equal(state.cold.length, 1);
  assert.equal(coldPasses(state), 1);
});

test("an interrupted listening session makes the same-day check ineligible", () => {
  const state = ladder({ log: [{ s: 1, l: 0, acc: 1, rt: 500, pass: true, at: 1 }] });
  assert.equal(coldDue(state), true);
  assert.equal(coldDue(state, { step: 0, done: false, secs: 0, n: 0, c: 0, heard: true }), false);
  assert.equal(coldDue(state, { step: 0, done: false, secs: 0, n: 1, c: 1 }), false);
});

test("a new date gets a fresh plan instead of yesterday's pinned steps", () => {
  const state = {
    ladder: ladder({ log: [{ s: 1, l: 0, acc: 1, rt: 500, pass: true, at: 1 }] }),
    days: { "2026-12-23": { step: 1, done: false, secs: 10, n: 1, c: 1, plan: [{ game: "ladder", count: 10, name: "Perfect pitch" }] } },
  };
  assert.equal(plan(state, "2026-12-23")[0].game, "ladder");
  assert.equal(plan(state, "2026-12-24")[0].game, "cold");
});

test("a pinned memory check is removed when that date is no longer eligible", () => {
  const state = {
    ladder: ladder({ log: [{ s: 1, l: 0, acc: 1, rt: 500, pass: true, at: 1 }] }),
    days: { "2026-12-24": { step: 0, done: false, secs: 0, n: 0, c: 0, heard: true, plan: [
      { game: "cold", count: 12, name: "From memory" },
      { game: "ladder", count: 10, name: "Perfect pitch" },
    ] } },
  };
  const steps = plan(state, "2026-12-24");
  assert.deepEqual(steps.map((step) => step.game), ["ladder"]);
  assert.equal(steps[0].position, 1);
  assert.equal(resumeIndex(steps, 0), 0);
  assert.equal(resumeIndex(steps, 1), 0);
  assert.equal(resumeIndex(steps, 2), 1);
});
