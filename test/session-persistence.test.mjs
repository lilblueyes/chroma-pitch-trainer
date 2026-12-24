import test from "node:test";
import assert from "node:assert/strict";
import { completeDailyStep, get, markHeard, record } from "../src/lib/store.ts";

test("completed results and daily advancement persist before the result screen is dismissed", () => {
  const state = { days: {} };
  assert.equal(completeDailyStep(state, "2026-12-24", 1, true, { n: 20, c: 17 }, 42), true);
  assert.deepEqual(state.days["2026-12-24"], {
    step: 2,
    done: true,
    secs: 42,
    n: 0,
    c: 0,
    sessionN: 20,
    sessionC: 17,
  });
  assert.equal(completeDailyStep(state, "2026-12-24", 1, true, { n: 20, c: 17 }, 42), false);
  assert.equal(state.days["2026-12-24"].sessionN, 20);
});

test("answer and listening activity remain on the session's date after midnight", () => {
  const state = get();
  state.days = {};
  const sessionDate = "2026-12-23";
  record(state, true, undefined, undefined, sessionDate);
  markHeard(sessionDate);
  assert.equal(get().days[sessionDate].n, 1);
  assert.equal(get().days[sessionDate].heard, true);
  assert.equal(get().days["2026-12-24"], undefined);
});
