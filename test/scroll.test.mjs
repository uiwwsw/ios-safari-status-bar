import assert from "node:assert/strict";
import test from "node:test";
import { mountStatusBar } from "../dist/index.js";

test("scrolling refreshes Safari tints with and without an overlay", async (t) => {
  const strips = [];
  const layer = (backgroundColor, bottom) => ({
    backgroundColor, opacity: "1", hasAttribute: () => false,
    getBoundingClientRect: () => ({ top: 0, bottom, left: 0, right: 400 }),
  });
  const overlay = layer("rgba(0, 0, 0, 0.5)", 800);
  const header = layer("#ffd84d", 52);
  const body = layer("#fbfaf6", 800);
  body.appendChild = (node) => strips.push(node);
  const view = Object.assign(new EventTarget(), {
    innerWidth: 400, innerHeight: 800, getComputedStyle: (el) => el,
    visualViewport: new EventTarget(),
  });
  const doc = {
    body, documentElement: body, defaultView: view,
    querySelectorAll: () => [],
    elementsFromPoint: () => [overlay, header, body],
    createElement: () => ({
      style: {}, isConnected: true, setAttribute() {},
      replaceWith(next) { strips[strips.indexOf(this)] = next; },
      remove() { strips.splice(strips.indexOf(this), 1); },
    }),
  };
  const globals = {
    window: view, document: doc,
    MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    globalThis[key] = value;
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const stop = mountStatusBar({ syncThemeColor: false });
  try {
    for (const [target, event] of [[view, "scroll"], [view.visualViewport, "resize"]]) {
      const [top, bottom] = strips;
      target.dispatchEvent(new Event(event));
      await new Promise((resolve) => setTimeout(resolve, 250));
      assert.equal(strips.length, 2);
      assert.notEqual(strips[0], top);
      assert.notEqual(strips[1], bottom);
      assert.ok(strips[0].style.cssText.includes("background-color:rgb(128, 108, 39)"));
      assert.ok(strips[1].style.cssText.includes("background-color:rgb(126, 125, 123)"));
    }

    // The first scroll clears the dim. The next one must refresh the unchanged header.
    overlay.backgroundColor = "transparent";
    for (let i = 0; i < 2; i++) {
      const [top] = strips;
      view.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => setTimeout(resolve, 250));
      assert.equal(strips.length, 1);
      assert.notEqual(strips[0], top);
      assert.ok(strips[0].style.cssText.includes("background-color:#ffd84d"));
    }

    // Safari shifts fixed boxes out of the hit test during a bounce at either end.
    Object.assign(header, { position: "fixed", visibility: "visible", isConnected: true, closest: () => null });
    body.scrollHeight = 1600;
    const scrollTo = async (y, offset = 0) => {
      view.scrollY = y;
      header.getBoundingClientRect = () => ({ top: offset, bottom: offset + 52, left: 0, right: 400 });
      doc.elementsFromPoint = () => offset ? [body] : [header, body];
      view.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      assert.ok(strips[0].style.cssText.includes(`background-color:${header.backgroundColor}`), `scrollY=${y}`);
      if (offset) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        assert.match(strips[0].style.cssText, /background-color:#ffd84d/);
      }
    };
    await scrollTo(800);
    await scrollTo(990, -190);
    await scrollTo(400);
    await scrollTo(-120, 120);
    header.backgroundColor = "#ff0000";
    await scrollTo(0);
    header.backgroundColor = "#ffd84d";
    await scrollTo(100);

    // A status bar tap returns to zero while hit testing briefly sees only the page.
    view.scrollY = 600;
    view.dispatchEvent(new Event("scroll"));
    const previous = strips[0];
    view.scrollY = 0;
    doc.elementsFromPoint = () => [body];
    view.dispatchEvent(new Event("scroll"));
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.notEqual(strips[0], previous);
    assert.match(strips[0].style.cssText, /background-color:#ffd84d/);
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.match(strips[0].style.cssText, /background-color:#ffd84d/);
    header.isConnected = false;
    view.dispatchEvent(new Event("scrollend"));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.match(strips[0].style.cssText, /background-color:#fbfaf6/);
  } finally {
    stop();
  }
  assert.equal(strips.length, 0);
});
