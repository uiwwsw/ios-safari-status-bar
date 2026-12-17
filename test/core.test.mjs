import assert from "node:assert/strict";
import test from "node:test";
import { compositeColor, mixWithBlack, readTopEdgeColors, resolveStackColor, withOpacity } from "../dist/index.js";

test("mixWithBlack darkens like a black dim of the given opacity", () => {
  assert.equal(mixWithBlack("#ffffff", 0.6), "rgb(102, 102, 102)");
  assert.equal(mixWithBlack("#0090e2", 0.6), "rgb(0, 58, 90)");
  assert.equal(mixWithBlack("#fff", 0.5), "rgb(128, 128, 128)");
  assert.equal(mixWithBlack("var(--brand)", 0.6), "var(--brand)");
});

test("compositeColor flattens a translucent dim over the real header into an opaque color", () => {
  assert.equal(compositeColor("rgba(0, 0, 0, 0.6)", "#ffffff"), "rgb(102, 102, 102)");
  assert.equal(compositeColor("rgb(0 0 0 / 60%)", "rgb(0, 144, 226)"), "rgb(0, 58, 90)");
  assert.equal(compositeColor("color(srgb 0 0 0 / 0.5)", "#ffffff"), "rgb(128, 128, 128)");
  assert.equal(compositeColor("transparent", "#0090e2"), "rgb(0, 144, 226)");
});

test("resolveStackColor reads the first opaque surface and skips transparent wrappers", () => {
  assert.deepEqual(
    resolveStackColor(["rgba(0, 0, 0, 0)", "rgb(255, 255, 255)", "rgb(0, 144, 226)"], "#fff"),
    { color: "rgb(255, 255, 255)", dimmed: false },
  );
  assert.deepEqual(resolveStackColor([], "#ffffff"), { color: "#ffffff", dimmed: false });
});

test("resolveStackColor composites dims over the header beneath", () => {
  assert.deepEqual(
    resolveStackColor(["transparent", "rgba(0, 0, 0, 0.6)", "rgb(0, 144, 226)"], "#fff"),
    { color: "rgb(0, 58, 90)", dimmed: true },
  );
  assert.deepEqual(
    resolveStackColor(["rgba(0, 0, 0, 0.5)", "rgba(0, 0, 0, 0.5)", "#ffffff"], "#fff"),
    { color: "rgb(64, 64, 64)", dimmed: true },
  );
});

test("a manual color replaces the surface but dims still apply", () => {
  assert.deepEqual(resolveStackColor(["rgb(0, 144, 226)"], "#fff", "#ffffff"), {
    color: "#ffffff",
    dimmed: false,
  });
  assert.deepEqual(
    resolveStackColor(["rgba(0, 0, 0, 0.6)", "rgb(0, 144, 226)"], "#fff", "#ffffff"),
    { color: "rgb(102, 102, 102)", dimmed: true },
  );
});

test("withOpacity applies opacity to parsed colors and returns original for unparsable or opacity >= 1", () => {
  assert.equal(withOpacity("#000000", 0.6), "rgba(0, 0, 0, 0.6)");
  assert.equal(withOpacity("rgba(0, 0, 0, 0.5)", 0.5), "rgba(0, 0, 0, 0.25)");
  assert.equal(withOpacity("#fff", 1), "#fff");
  assert.equal(withOpacity("var(--x)", 0.5), "var(--x)");
});

test("resolveStackColor with withOpacity produces correct result", () => {
  assert.deepEqual(
    resolveStackColor([withOpacity("#000000", 0.6), "#ffffff"], "#ffffff"),
    { color: "rgb(102, 102, 102)", dimmed: true },
  );
});

test("a fading native backdrop contributes its painted opacity to the status bar", () => {
  const body = {};
  const root = {};
  const dialog = { hasAttribute: () => false, matches: (selector) => selector === ":modal" };
  const doc = {
    body,
    documentElement: root,
    defaultView: {
      innerWidth: 400,
      getComputedStyle: (element, pseudo) => {
        if (element === dialog && pseudo === "::backdrop") {
          return { backgroundColor: "rgba(0, 0, 0, 0.5)", opacity: "0.5" };
        }
        return { backgroundColor: "rgb(255, 255, 255)" };
      },
    },
    querySelectorAll: (selector) => (selector === "dialog:modal" ? [dialog] : []),
    elementsFromPoint: () => [],
  };
  assert.deepEqual(resolveStackColor(readTopEdgeColors(doc), "#fff"), {
    color: "rgb(191, 191, 191)",
    dimmed: true,
  });
});

test("a sheet keeps the header available when it returns to the top edge", () => {
  let locked = false;
  let top = 0;
  const layer = (backgroundColor, y) => ({
    backgroundColor,
    isConnected: true,
    hasAttribute: () => false,
    closest: () => null,
    getBoundingClientRect: () => ({ top: y(), bottom: y() + 60, left: 0, right: 400 }),
  });
  const header = layer("rgb(255, 216, 77)", () => top);
  const dim = layer("rgba(0, 0, 0, 0.5)", () => 0);
  const doc = {
    body: {},
    documentElement: {},
    defaultView: {
      innerWidth: 400,
      getComputedStyle: (element) => ({
        backgroundColor: element.backgroundColor ?? "#fff",
        opacity: "1",
        pointerEvents: locked && element !== dim ? "none" : "auto",
      }),
    },
    querySelectorAll: () => [],
    elementsFromPoint: () => locked ? [dim] : [header],
  };
  const read = () => resolveStackColor(readTopEdgeColors(doc), "#fff");
  assert.equal(read().color, "rgb(255, 216, 77)");
  locked = true;
  assert.equal(read().color, "rgb(128, 108, 39)");
  top = -100;
  assert.equal(read().color, "rgb(128, 128, 128)");
  top = 0;
  assert.equal(read().color, "rgb(128, 108, 39)");
  locked = false;
  assert.equal(read().color, "rgb(255, 216, 77)");
});
