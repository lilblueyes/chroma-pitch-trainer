import test from "node:test";
import assert from "node:assert/strict";

test("a failed localStorage write leaves the visible state unchanged", async () => {
  globalThis.window = {};
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => { throw new Error("quota exceeded"); },
  };
  const store = await import("../src/lib/store.ts");
  const before = store.get().settings.naming;
  const saved = store.update((state) => { state.settings.naming = before === "sharp" ? "flat" : "sharp"; });
  assert.equal(saved, false);
  assert.equal(store.get().settings.naming, before);
  assert.equal(store.hasPersistenceFailure(), true);
});
