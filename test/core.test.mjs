import assert from "node:assert/strict";
import test from "node:test";
import {
  getStatusBarState,
  mixWithBlack,
  pushStatusBarOverlay,
  setStatusBarColor,
  subscribeStatusBar,
} from "../dist/index.js";

test("mixWithBlack darkens like a black dim of the given opacity", () => {
  assert.equal(mixWithBlack("#ffffff", 0.6), "rgb(102, 102, 102)");
  assert.equal(mixWithBlack("#0090e2", 0.6), "rgb(0, 58, 90)");
  assert.equal(mixWithBlack("#fff", 0.5), "rgb(128, 128, 128)");
  assert.equal(mixWithBlack("rgb(0, 144, 226)", 0.6), "rgb(0, 58, 90)");
  assert.equal(mixWithBlack("var(--brand)", 0.6), "var(--brand)");
});

test("the latest declared color wins and releasing restores the previous one", () => {
  assert.equal(getStatusBarState().color, "#ffffff");
  const releaseBlue = setStatusBarColor("#0090e2");
  const releaseRed = setStatusBarColor("#ff0000");
  assert.equal(getStatusBarState().color, "#ff0000");
  releaseRed();
  assert.equal(getStatusBarState().color, "#0090e2");
  releaseBlue();
  assert.equal(getStatusBarState().color, "#ffffff");
});

test("an overlay darkens the current color and sits just above its dim", () => {
  const seen = [];
  const unsubscribe = subscribeStatusBar((state) => seen.push(state));
  const releaseBlue = setStatusBarColor("#0090e2");
  const releaseLow = pushStatusBarOverlay({ zIndex: 50 });
  const releaseHigh = pushStatusBarOverlay({ zIndex: 70, opacity: 0.5 });
  assert.deepEqual(getStatusBarState(), {
    color: "rgb(0, 72, 113)",
    dimmed: true,
    zIndex: 71,
  });
  releaseHigh();
  assert.deepEqual(getStatusBarState(), {
    color: "rgb(0, 58, 90)",
    dimmed: true,
    zIndex: 51,
  });
  releaseLow();
  releaseBlue();
  assert.deepEqual(getStatusBarState(), {
    color: "#ffffff",
    dimmed: false,
    zIndex: 40,
  });
  unsubscribe();
  assert.ok(seen.length >= 4);
});
