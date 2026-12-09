"use client";

import { useEffect } from "react";
import { mountStatusBar, setStatusBarColor, type StatusBarOptions } from "./index.js";

export {
  compositeColor,
  getStatusBarState,
  mixWithBlack,
  parseColor,
  readTopEdgeColors,
  refreshStatusBar,
  resolveStackColor,
  STATUS_BAR_ATTRIBUTE,
  subscribeStatusBar,
  withOpacity,
} from "./index.js";
export type { StatusBarOptions, StatusBarState } from "./index.js";

/** Mount once near the root. Starts auto mode. */
export function IosStatusBarHost({ fallbackColor, height, syncThemeColor }: StatusBarOptions) {
  useEffect(
    () => mountStatusBar({ fallbackColor, height, syncThemeColor }),
    [fallbackColor, height, syncThemeColor],
  );
  return null;
}

/** Override the detected surface color while this component is mounted. Dims still apply on top. */
export function IosStatusBar({ color }: Readonly<{ color: string }>) {
  useEffect(() => setStatusBarColor(color), [color]);
  return null;
}
