/**
 * ios-safari-status-bar
 *
 * iOS Safari 26+ no longer reads `<meta name="theme-color">`. It tints the status bar
 * from the background of the fixed/sticky element touching the top edge, and it does not
 * re-read that element when only its color changes. This module paints a strip in the
 * status bar area and replaces it with a new element on every change, so Safari picks
 * up the new color (for example while a modal dim is open).
 */

export type StatusBarOptions = Readonly<{
  /** Color used when no screen declares one. Default `#ffffff`. */
  fallbackColor?: string;
  /** CSS length of the strip. Default `env(safe-area-inset-top)`. */
  height?: string;
  /** z-index of the strip when no overlay is active. Default `40`. */
  baseZIndex?: number;
  /** Also keep `<meta name="theme-color">` in sync. Default `true`. */
  syncThemeColor?: boolean;
}>;

export type OverlayOptions = Readonly<{
  /** z-index of the dim. The strip is raised just above it. */
  zIndex: number;
  /** Black opacity of the dim. Default `0.6`. */
  opacity?: number;
  /**
   * The dim element. When given, the status bar is darkened only while this element is
   * the first opaque surface at the top edge, and it is released when the element leaves
   * the DOM even without an explicit release call.
   */
  element?: Element | null;
}>;

export type StatusBarState = Readonly<{
  color: string;
  zIndex: number;
  dimmed: boolean;
}>;

type BaseEntry = { id: number; color: string };
type OverlayEntry = { id: number; opacity: number; zIndex: number };

const bases: BaseEntry[] = [];
const overlays: OverlayEntry[] = [];
const listeners = new Set<(state: StatusBarState) => void>();
let nextId = 0;
let options: Required<StatusBarOptions> = {
  baseZIndex: 40,
  fallbackColor: "#ffffff",
  height: "env(safe-area-inset-top)",
  syncThemeColor: true,
};
let strip: HTMLElement | null = null;
let mountCount = 0;
let state: StatusBarState = {
  color: options.fallbackColor,
  dimmed: false,
  zIndex: options.baseZIndex,
};

function parseColor(color: string) {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim());
  if (hex) {
    const value =
      hex[1].length === 3
        ? [...hex[1]].map((digit) => digit + digit).join("")
        : hex[1];
    return [0, 2, 4].map((start) =>
      Number.parseInt(value.slice(start, start + 2), 16),
    );
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(color);
  return rgb ? rgb.slice(1, 4).map(Number) : null;
}

/** The color of `color` covered by black at `opacity`. Unparsable colors are returned as is. */
export function mixWithBlack(color: string, opacity: number) {
  const channels = parseColor(color);
  if (!channels) return color;
  const [r, g, b] = channels.map((channel) =>
    Math.round(channel * (1 - opacity)),
  );
  return `rgb(${r}, ${g}, ${b})`;
}

function computeState(): StatusBarState {
  const base = bases.at(-1)?.color ?? options.fallbackColor;
  const overlay = overlays.reduce<OverlayEntry | null>(
    (top, entry) => (top === null || entry.zIndex >= top.zIndex ? entry : top),
    null,
  );
  return overlay
    ? {
        color: mixWithBlack(base, overlay.opacity),
        dimmed: true,
        zIndex: overlay.zIndex + 1,
      }
    : { color: base, dimmed: false, zIndex: options.baseZIndex };
}

function syncThemeColor(color: string) {
  let meta = document.head.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  if (meta.content !== color) meta.content = color;
}

function render() {
  if (typeof document === "undefined" || mountCount === 0) return;
  // A new element on every change: Safari re-samples only when the top element changes.
  const next = document.createElement("div");
  next.setAttribute("aria-hidden", "true");
  next.setAttribute("data-ios-status-bar", "");
  if (state.dimmed) next.setAttribute("data-ios-status-bar-dimmed", "");
  Object.assign(next.style, {
    backgroundColor: state.color,
    height: options.height,
    left: "0",
    position: "fixed",
    right: "0",
    top: "0",
    zIndex: String(state.zIndex),
  });
  if (strip?.isConnected) strip.replaceWith(next);
  else document.body.appendChild(next);
  strip = next;
  if (options.syncThemeColor) syncThemeColor(state.color);
}

function update() {
  const next = computeState();
  if (
    next.color === state.color &&
    next.zIndex === state.zIndex &&
    next.dimmed === state.dimmed &&
    strip?.isConnected
  ) {
    return;
  }
  state = next;
  render();
  for (const listener of listeners) listener(state);
}

/**
 * Paint the status bar strip. Call once on the client; returns a function that removes it.
 * Calling it again only updates the options.
 */
export function mountStatusBar(nextOptions: StatusBarOptions = {}) {
  options = { ...options, ...nextOptions };
  mountCount += 1;
  state = computeState();
  render();
  return () => {
    mountCount -= 1;
    if (mountCount === 0) {
      strip?.remove();
      strip = null;
    }
  };
}

/** Declare the status bar color of the current screen. The latest declaration wins. */
export function setStatusBarColor(color: string) {
  const entry = { color, id: nextId++ };
  bases.push(entry);
  update();
  return () => {
    const index = bases.indexOf(entry);
    if (index >= 0) bases.splice(index, 1);
    update();
  };
}

/**
 * Returns true when `element` is the first opaque surface at the top edge. Transparent
 * wrappers (for example a dialog's full-screen container) are skipped, and a full-screen
 * popup that covers the dim makes it false.
 */
export function isTopEdgeVisible(element: Element) {
  const visible = document
    .elementsFromPoint(window.innerWidth / 2, 1)
    .find((candidate) => {
      if (candidate.hasAttribute("data-ios-status-bar")) return false;
      const color = getComputedStyle(candidate).backgroundColor;
      return !(
        color === "transparent" ||
        /^rgba\(.*,\s*0\)$/.test(color) ||
        /\/\s*0\)$/.test(color)
      );
    });
  return visible === element;
}

/** Darken the status bar like a dim at `zIndex`. Returns a function that releases it. */
export function pushStatusBarOverlay({
  element,
  opacity = 0.6,
  zIndex,
}: OverlayOptions) {
  const entry: OverlayEntry = { id: nextId++, opacity, zIndex };
  let active = false;
  const set = (next: boolean) => {
    if (next === active) return;
    active = next;
    if (next) overlays.push(entry);
    else {
      const index = overlays.indexOf(entry);
      if (index >= 0) overlays.splice(index, 1);
    }
    update();
  };

  if (!element) {
    set(true);
    return () => set(false);
  }

  const check = () => set(element.isConnected && isTopEdgeVisible(element));
  let frame = requestAnimationFrame(check);
  // Re-check after open animations settle.
  const timeout = setTimeout(check, 250);
  // Sheets closed by drag can leave the DOM without a release call.
  const observer = new MutationObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(check);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    set(false);
  };
}

/** Current color/z-index of the strip. */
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
