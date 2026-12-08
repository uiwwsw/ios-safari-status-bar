/**
 * ios-safari-status-bar
 *
 * iOS Safari 26+ no longer reads `<meta name="theme-color">`. It tints the status bar from the
 * background-color of a fixed/sticky element touching the top edge that is more than 10px tall
 * and spans the width, and it does not re-read that element when only its color changes.
 *
 * Auto mode: this module watches what is actually painted at the top edge (headers, dims,
 * popups), flattens translucent layers into one opaque color, and puts an invisible strip on
 * top that carries that color. The strip is `position: fixed` (no layout change),
 * `background-clip: text` (paints no pixels) and `pointer-events: none` (taps pass through).
 * It is replaced with a new element on every change so Safari samples it again.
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
let mountCount = 0;
let frame = 0;
let stopWatching: (() => void) | null = null;
let state: StatusBarState = { color: options.fallbackColor, dimmed: false };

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

/**
 * Background colors at the top edge of `doc`, frontmost first, ending with the page background.
 * The strip itself is excluded.
 */
export function readTopEdgeColors(doc: Document = document) {
  const view = doc.defaultView ?? window;
  const stack = doc
    .elementsFromPoint(view.innerWidth / 2, 1)
    .filter((element) => !element.hasAttribute(STATUS_BAR_ATTRIBUTE));
  return [
    ...stack.map((element) => view.getComputedStyle(element).backgroundColor),
    view.getComputedStyle(doc.body).backgroundColor,
    view.getComputedStyle(doc.documentElement).backgroundColor,
  ];
}

function readTopEdge(): StatusBarState {
  return resolveStackColor(readTopEdgeColors(), options.fallbackColor, manualColors.at(-1)?.color);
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

function render() {
  // A new element on every change: Safari re-samples only when the top element changes.
  const next = document.createElement("div");
  next.setAttribute("aria-hidden", "true");
  next.setAttribute(STATUS_BAR_ATTRIBUTE, "");
  if (state.dimmed) next.setAttribute("data-ios-status-bar-dimmed", "");
  next.style.cssText = [
    "position:fixed",
    "top:0",
    "left:0",
    "right:0",
    `height:${options.height}`,
    `z-index:${MAX_Z_INDEX}`,
    "pointer-events:none",
    "color:transparent",
    `background-color:${state.color}`,
    // Opaque background-color for Safari to read, but no painted pixels on screen.
    "-webkit-background-clip:text",
    "background-clip:text",
  ].join(";");
  if (strip?.isConnected) strip.replaceWith(next);
  else document.body.appendChild(next);
  strip = next;
  if (options.syncThemeColor) syncThemeColor(state.color);
}

function update() {
  if (mountCount === 0) return;
  const next = readTopEdge();
  if (next.color === state.color && next.dimmed === state.dimmed && strip?.isConnected) return;
  state = next;
  render();
  for (const listener of listeners) listener(state);
}

/** Re-read the top edge on the next frame. Called automatically on scroll, resize and DOM changes. */
export function refreshStatusBar() {
  if (typeof window === "undefined" || mountCount === 0) return;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(update);
}

function watch() {
  const schedule = () => refreshStatusBar();
  const observer = new MutationObserver((records) => {
    // Ignore our own strip swaps.
    const ownOnly = records.every(
      (record) =>
        (record.target as Element).hasAttribute?.(STATUS_BAR_ATTRIBUTE) ||
        [...record.addedNodes, ...record.removedNodes].every(
          (node) => (node as Element).hasAttribute?.(STATUS_BAR_ATTRIBUTE),
        ),
    );
    if (!ownOnly) schedule();
  });
  observer.observe(document.body, {
    attributeFilter: ["class", "style", "hidden", "open"],
    attributes: true,
    childList: true,
    subtree: true,
  });
  const events = ["scroll", "resize", "transitionend", "animationend", "pageshow"] as const;
  for (const name of events) window.addEventListener(name, schedule, { capture: true, passive: true });
  return () => {
    observer.disconnect();
    for (const name of events) window.removeEventListener(name, schedule, { capture: true });
    cancelAnimationFrame(frame);
  };
}

/**
 * Start auto mode. Call once on the client; returns a function that stops it.
 * Calling it again only updates the options.
 */
export function mountStatusBar(nextOptions: StatusBarOptions = {}) {
  options = { ...options, ...nextOptions };
  mountCount += 1;
  if (typeof window !== "undefined") {
    stopWatching ??= watch();
    state = readTopEdge();
    render();
  }
  return () => {
    mountCount -= 1;
    if (mountCount === 0) {
      stopWatching?.();
      stopWatching = null;
      strip?.remove();
      strip = null;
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
