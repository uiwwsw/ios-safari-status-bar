/**
 * @uiwwsw/ios-safari-status-bar
 *
 * iOS Safari 26+ no longer reads `<meta name="theme-color">`. It tints the status bar from the
 * background-color of the fixed/sticky element at the top edge that is more than 10px tall and
 * spans the width. A translucent full-screen layer or a `::backdrop` counts as a dimming layer
 * there and the previous color is kept, so a status bar that should darken under a modal
 * stays bright.
 *
 * Auto mode: this module reads what is at the top edge (headers, dims, dialogs, popovers),
 * flattens translucent layers into one opaque color, and puts a strip on top that carries that
 * color. Safari reads the CSS value, not the painted pixels, so the strip is
 * `background-clip: text` (paints nothing), `position: fixed` (no layout change) and
 * `pointer-events: none` (taps pass through). It is replaced with a new element on every change
 * so Safari samples it again.
 *
 * Opacity on a layer or its ancestors is folded in, the `::backdrop` of modal dialogs and open
 * popovers is included (the strip then joins the top layer), and fades are followed frame by
 * frame.
 */

export type StatusBarOptions = Readonly<{
  /** Color used when nothing opaque is found at the top edge. Default `#ffffff`. */
  fallbackColor?: string;
  /** CSS height of the strip. Safari needs more than 10px. Default `max(11px, env(safe-area-inset-top))`. */
  height?: string;
  /** Also keep `<meta name="theme-color">` in sync (Android, older iOS). Default `true`. */
  syncThemeColor?: boolean;
}>;

export type StatusBarState = Readonly<{
  /** Opaque color carried by the strip. */
  color: string;
  /** True when a translucent layer (a dim) was composited on top. */
  dimmed: boolean;
}>;

type Rgba = [number, number, number, number];

export const STATUS_BAR_ATTRIBUTE = "data-ios-status-bar";
const MAX_Z_INDEX = "2147483647";

const manualColors: { color: string }[] = [];
const listeners = new Set<(state: StatusBarState) => void>();
let options: Required<StatusBarOptions> = {
  fallbackColor: "#ffffff",
  height: "max(11px, env(safe-area-inset-top))",
  syncThemeColor: true,
};
let strip: HTMLElement | null = null;
let bottomStrip: HTMLElement | null = null;
let mountCount = 0;
let frame = 0;
let stopWatching: (() => void) | null = null;
let state: StatusBarState = { color: options.fallbackColor, dimmed: false };
let bottomState: StatusBarState = { color: options.fallbackColor, dimmed: false };
let topLayer = 0;
let backdropSheet: CSSStyleSheet | null = null;

/** Parses `#rgb`, `#rrggbb`, `rgb()`/`rgba()` (comma or space syntax) and `color(srgb ...)`. */
export function parseColor(color: string): Rgba | null {
  const value = color.trim();
  if (value === "transparent") return [0, 0, 0, 0];
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value);
  if (hex) {
    const digits =
      hex[1].length === 3
        ? [...hex[1]].map((digit) => digit + digit).join("")
        : hex[1];
    const [r, g, b] = [0, 2, 4].map((start) =>
      Number.parseInt(digits.slice(start, start + 2), 16),
    );
    return [r, g, b, 1];
  }
  const rgb =
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(
      value,
    );
  if (rgb) {
    const alpha =
      rgb[4] === undefined
        ? 1
        : Number(rgb[4]) / (rgb[5] === "%" ? 100 : 1);
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha];
  }
  const srgb =
    /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/i.exec(
      value,
    );
  if (srgb) {
    return [
      Number(srgb[1]) * 255,
      Number(srgb[2]) * 255,
      Number(srgb[3]) * 255,
      srgb[4] === undefined ? 1 : Number(srgb[4]),
    ];
  }
  return null;
}

/**
 * Returns `color` with `opacity` applied. If `color` cannot be parsed or `opacity >= 1`,
 * returns `color` unchanged. Otherwise returns `rgba(r, g, b, a)` where r,g,b are rounded
 * integers and a = original alpha * max(0, opacity), rounded to 3 decimals.
 */
export function withOpacity(color: string, opacity: number): string {
  const parsed = parseColor(color);
  if (!parsed || opacity >= 1) return color;
  const [r, g, b, a] = parsed;
  const newAlpha = Math.round(Math.max(0, a * opacity) * 1000) / 1000;
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${newAlpha})`;
}

function toRgb([r, g, b]: Rgba) {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

/**
 * The opaque color seen when `top` (possibly translucent) is painted over `bottom`.
 * Unparsable colors fall back to `bottom`.
 */
export function compositeColor(top: string, bottom: string) {
  const over = parseColor(top);
  const under = parseColor(bottom);
  if (!under) return bottom;
  if (!over) return toRgb(under);
  const [r, g, b, a] = over;
  return toRgb([
    r * a + under[0] * (1 - a),
    g * a + under[1] * (1 - a),
    b * a + under[2] * (1 - a),
    1,
  ]);
}

/** The color of `color` covered by black at `opacity`. Unparsable colors are returned as is. */
export function mixWithBlack(color: string, opacity: number) {
  return parseColor(color) ? compositeColor(`rgba(0, 0, 0, ${opacity})`, color) : color;
}

/**
 * Flattens background colors listed from the frontmost layer down into the opaque color the
 * eye sees. Transparent layers are skipped, translucent layers are composited onto whatever is
 * below them, and the first opaque layer ends the walk. `base` replaces that first opaque
 * layer when given (a manually declared color), and `fallback` is used when none is found.
 */
export function resolveStackColor(
  colors: readonly string[],
  fallback: string,
  base?: string,
): StatusBarState {
  const translucent: string[] = [];
  let bottom = fallback;
  for (const color of colors) {
    const parsed = parseColor(color);
    if (!parsed || parsed[3] === 0) continue;
    if (parsed[3] < 1) {
      translucent.push(color);
      continue;
    }
    bottom = color;
    break;
  }
  if (base) bottom = base;
  const color = translucent.reduceRight(
    (under, over) => compositeColor(over, under),
    bottom,
  );
  return { color, dimmed: translucent.length > 0 };
}

const lastPageStack = new WeakMap<Document, Element[]>();
const lastBottomPageStack = new WeakMap<Document, Element[]>();

/** Open modal dialogs and popovers (the top layer), in document order. The strip is excluded. */
function topLayerElements(doc: Document) {
  const found = new Set<Element>();
  for (const selector of ["dialog:modal", ":popover-open"]) {
    try {
      for (const element of doc.querySelectorAll(selector)) {
        if (!element.hasAttribute(STATUS_BAR_ATTRIBUTE)) found.add(element);
      }
    } catch {
      // The selector is unknown to this browser, so it has no such top layer either.
    }
  }
  return [...found];
}

function isModal(element: Element) {
  try {
    return element.matches(":modal");
  } catch {
    return false;
  }
}

/** The opacity an element is painted with: its own times every ancestor's. */
function paintedOpacity(element: Element, view: Window) {
  let opacity = 1;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const value = Number(view.getComputedStyle(node).opacity);
    if (!Number.isNaN(value)) opacity *= value;
  }
  return opacity;
}

/**
 * Background colors at the given edge of `doc`, frontmost first, ending with the page background.
 * The strip itself is excluded. Opacity on a layer or its ancestors is folded into its alpha.
 * The `::backdrop` of modal dialogs and open popovers is included, and the page behind a modal
 * is still read although the modal hides it from hit testing.
 */
function readEdgeColors(doc: Document, bottom: boolean) {
  const view = doc.defaultView ?? window;
  const x = view.innerWidth / 2;
  const y = bottom ? view.innerHeight - 1 : 1;
  const covers = (element: Element) => {
    const box = element.getBoundingClientRect();
    return box.top <= y && box.bottom >= y && box.left <= x && box.right >= x;
  };
  const topLayer = topLayerElements(doc);
  const hits = doc.elementsFromPoint(x, y).filter((element) => {
    if (element.hasAttribute(STATUS_BAR_ATTRIBUTE)) return false;
    // A point on a ::backdrop reports its dialog, whose own box may be elsewhere.
    return covers(element);
  });
  const inTopLayer = hits.filter((hit) => topLayer.some((element) => element.contains(hit)));
  let page = hits.filter((hit) => !inTopLayer.includes(hit));
  // An open modal hides the page from hit testing: a modal dialog makes it inert, and dialog
  // libraries set `inert` or `pointer-events: none` on it. Elements that were at the edge
  // before and are only hidden in that way are still what the eye sees there, so keep them.
  const modalOpen = topLayer.some(isModal);
  const before = (bottom ? lastBottomPageStack : lastPageStack).get(doc) ?? [];
  // Keep the pre-sheet stack even if a sticky header briefly leaves the viewport.
  const pageLocked = view.getComputedStyle(doc.body).pointerEvents === "none";
  // Safari may report just the canvas during a status-bar jump to the top.
  const canvasOnly = !bottom && view.scrollY <= 0 &&
    page.every((el) => el === doc.body || el === doc.documentElement);
  const hidden = before.filter(
    (element) =>
      element.isConnected &&
      !page.includes(element) &&
      covers(element) &&
      (modalOpen ||
        (canvasOnly && view.getComputedStyle(element).position === "fixed" &&
          view.getComputedStyle(element).visibility === "visible") ||
        element.closest("[inert]") !== null ||
        view.getComputedStyle(element).pointerEvents === "none"),
  );
  if (hidden.length === 0 && !pageLocked) {
    (bottom ? lastBottomPageStack : lastPageStack).set(doc, page);
  } else {
    const kept = before.filter((element) => page.includes(element) || hidden.includes(element));
    const added = page.filter((element) => !before.includes(element));
    page = canvasOnly ? [...kept, ...added] : [...added, ...kept];
  }
  const background = (element: Element) =>
    withOpacity(view.getComputedStyle(element).backgroundColor, paintedOpacity(element, view));
  return [
    ...inTopLayer.map(background),
    ...topLayer
      .map((element) => {
        const backdrop = view.getComputedStyle(element, "::backdrop");
        return withOpacity(backdrop.backgroundColor, Number(backdrop.opacity || 1));
      })
      .reverse(),
    ...page.map(background),
    view.getComputedStyle(doc.body).backgroundColor,
    view.getComputedStyle(doc.documentElement).backgroundColor,
  ];
}

/**
 * Background colors at the top edge of `doc`, frontmost first, ending with the page background.
 * The strip itself is excluded. Opacity on a layer or its ancestors is folded into its alpha.
 * The `::backdrop` of modal dialogs and open popovers is included, and the page behind a modal
 * is still read although the modal hides it from hit testing.
 */
export function readTopEdgeColors(doc: Document = document) {
  return readEdgeColors(doc, false);
}


function readTopEdge(): StatusBarState {
  return resolveStackColor(readTopEdgeColors(), options.fallbackColor, manualColors.at(-1)?.color);
}

function readBottomEdge(): StatusBarState {
  return resolveStackColor(readEdgeColors(document, true), options.fallbackColor);
}

function syncThemeColor(color: string) {
  let meta = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  if (meta.content !== color) meta.content = color;
}

/**
 * Safari treats any top-layer element that has a `::backdrop` as a dim and keeps the previous
 * color, so the strip's own backdrop must not be rendered. Returns false when that cannot be set.
 */
function removeStripBackdrop() {
  if (backdropSheet) return true;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`[${STATUS_BAR_ATTRIBUTE}]::backdrop{display:none}`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    backdropSheet = sheet;
    return true;
  } catch {
    return false;
  }
}

/** Creates a strip element with the given color and edge (top or bottom). */
function createStrip(color: string, edge: "top" | "bottom", dimmed: boolean) {
  const next = document.createElement("div");
  next.setAttribute("aria-hidden", "true");
  next.setAttribute(STATUS_BAR_ATTRIBUTE, "");
  if (edge === "bottom") next.setAttribute("data-ios-status-bar-bottom", "");
  if (dimmed) next.setAttribute("data-ios-status-bar-dimmed", "");
  next.style.cssText = [
    "position:fixed",
    edge === "top" ? "top:0" : "bottom:0",
    "left:0",
    "right:0",
    `height:${options.height}`,
    `z-index:${MAX_Z_INDEX}`,
    "pointer-events:none",
    // Reset what `popover` would add when the strip joins the top layer.
    edge === "top" ? "bottom:auto" : "top:auto",
    "width:auto",
    "margin:0",
    "border:0",
    "padding:0",
    "overflow:visible",
    "color:transparent",
    `background-color:${color}`,
    // Opaque background-color for Safari to read, but no painted pixels on screen.
    "-webkit-background-clip:text",
    "background-clip:text",
  ].join(";");
  return next;
}

function render() {
  // A new element on every change: Safari re-samples only when the top element changes.
  const topNext = createStrip(state.color, "top", state.dimmed);
  if (strip?.isConnected) strip.replaceWith(topNext);
  else document.body.appendChild(topNext);
  strip = topNext;

  // Leave Safari in control of the bottom toolbar outside a dim.
  if (bottomState.dimmed) {
    const bottomNext = createStrip(bottomState.color, "bottom", bottomState.dimmed);
    if (bottomStrip?.isConnected) bottomStrip.replaceWith(bottomNext);
    else document.body.appendChild(bottomNext);
    bottomStrip = bottomNext;
  } else if (bottomStrip?.isConnected) {
    bottomStrip.remove();
    bottomStrip = null;
  }

  if (topLayer > 0 && typeof topNext.showPopover === "function" && removeStripBackdrop()) {
    // Safari samples the frontmost element, and a dialog or popover sits above every z-index.
    // Shown last as a popover, the strip goes on top of them.
    topNext.setAttribute("popover", "manual");
    try {
      topNext.showPopover();
    } catch {
      topNext.removeAttribute("popover");
    }
    // Also show bottom strip as popover if it exists
    if (bottomStrip) {
      bottomStrip.setAttribute("popover", "manual");
      try {
        bottomStrip.showPopover();
      } catch {
        bottomStrip.removeAttribute("popover");
      }
    }
  }
  if (options.syncThemeColor) syncThemeColor(state.color);
}

/** True while a transition or a finite animation is running, e.g. a dim fading in. */
function isFading() {
  return (
    document.getAnimations?.().some(
      (animation) =>
        animation.playState === "running" &&
        Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)),
    ) ?? false
  );
}

function update(force = false) {
  if (mountCount === 0) return;
  // Safari can report the canvas instead of the fixed header during rubber banding
  // at either end. Normal scroll events sample again on return; 1px is rounding tolerance.
  const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight) + 1;
  if (window.scrollY < 0 || window.scrollY > maxScrollY) {
    if (isFading()) refreshStatusBar();
    return;
  }
  const next = readTopEdge();
  const nextBottom = readBottomEdge();
  const nextTopLayer = topLayerElements(document).length;
  const topChanged =
    next.color !== state.color ||
    next.dimmed !== state.dimmed ||
    nextTopLayer !== topLayer ||
    !strip?.isConnected;
  const bottomChanged =
    nextBottom.dimmed !== bottomState.dimmed ||
    (nextBottom.dimmed &&
      (nextBottom.color !== bottomState.color || !bottomStrip?.isConnected));
  if (topChanged || bottomChanged) {
    state = next;
    bottomState = nextBottom;
    topLayer = nextTopLayer;
    render();
    for (const listener of listeners) listener(state);
  } else if (force) {
    render();
  }
  // Follow a fade frame by frame so the status bar changes along with the dim.
  if (isFading()) refreshStatusBar();
}

/** Re-read the top edge on the next frame. Called automatically on scroll, resize and DOM changes. */
export function refreshStatusBar() {
  if (typeof window === "undefined" || mountCount === 0) return;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => update());
}

function watch() {
  const schedule = () => refreshStatusBar();
  const observer = new MutationObserver((records) => {
    // Ignore our own strip swaps.
    const ownOnly = records.every((record) => {
      const target = record.target as Element;
      if (target.hasAttribute?.(STATUS_BAR_ATTRIBUTE)) return true;
      // Attribute records list no nodes, so an empty list must not count as "all ours".
      const nodes = [...record.addedNodes, ...record.removedNodes];
      return (
        nodes.length > 0 &&
        nodes.every((node) => (node as Element).hasAttribute?.(STATUS_BAR_ATTRIBUTE))
      );
    });
    if (!ownOnly) schedule();
  });
  observer.observe(document.body, {
    attributeFilter: ["class", "style", "hidden", "open"],
    attributes: true,
    childList: true,
    subtree: true,
  });
  const events = [
    "scroll",
    "resize",
    "pageshow",
    "toggle",
    "transitionrun",
    "transitionend",
    "transitioncancel",
    "animationstart",
    "animationend",
    "animationcancel",
  ] as const;
  for (const name of events) window.addEventListener(name, schedule, { capture: true, passive: true });

  // Safari can reset both tints after its toolbar expands even when sampled colors are unchanged.
  const controller = new AbortController();
  let resampleTimer: ReturnType<typeof setTimeout> | null = null;
  const resample = () => {
    if (mountCount > 0) update(true);
  };
  let awayFromTop = window.scrollY > 0;
  const scheduleResample = () => {
    // Repaint on arrival as well as after the toolbar settles.
    if (awayFromTop && window.scrollY <= 0) resample();
    awayFromTop = window.scrollY > 0;
    if (resampleTimer) clearTimeout(resampleTimer);
    resampleTimer = setTimeout(resample, 150);
  };
  for (const view of [window, window.visualViewport]) {
    if (!view) continue;
    for (const name of ["scroll", "resize", "scrollend"] as const) {
      view.addEventListener(name, scheduleResample, { capture: true, passive: true, signal: controller.signal });
    }
  }

  return () => {
    observer.disconnect();
    for (const name of events) window.removeEventListener(name, schedule, { capture: true });
    controller.abort();
    if (resampleTimer) clearTimeout(resampleTimer);
    cancelAnimationFrame(frame);
  };
}

/**
 * Start auto mode. Call once on the client; returns a function that stops it.
 * Calling it again only updates the options.
 */
export function mountStatusBar(nextOptions: StatusBarOptions = {}) {
  // An option passed as `undefined` (a React prop left out) keeps the current value.
  const given = Object.entries(nextOptions).filter(([, value]) => value !== undefined);
  options = { ...options, ...Object.fromEntries(given) };
  mountCount += 1;
  if (typeof window !== "undefined") {
    stopWatching ??= watch();
    state = readTopEdge();
    bottomState = readBottomEdge();
    topLayer = topLayerElements(document).length;
    render();
  }
  return () => {
    mountCount -= 1;
    if (mountCount === 0) {
      stopWatching?.();
      stopWatching = null;
      strip?.remove();
      strip = null;
      bottomStrip?.remove();
      bottomStrip = null;
      if (backdropSheet) {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
          (sheet) => sheet !== backdropSheet,
        );
        backdropSheet = null;
      }
    }
  };
}

/**
 * Override the detected color of the opaque surface at the top edge while mounted. Dims on top
 * of it are still composited. The latest declaration wins.
 */
export function setStatusBarColor(color: string) {
  const entry = { color };
  manualColors.push(entry);
  refreshStatusBar();
  return () => {
    const index = manualColors.indexOf(entry);
    if (index >= 0) manualColors.splice(index, 1);
    refreshStatusBar();
  };
}

/** Current color carried by the strip. */
export function getStatusBarState() {
  return state;
}

/** Subscribe to strip changes. */
export function subscribeStatusBar(listener: (state: StatusBarState) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
