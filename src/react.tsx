"use client";

import { useEffect } from "react";
import {
  mountStatusBar,
  pushStatusBarOverlay,
  setStatusBarColor,
  type StatusBarOptions,
} from "./index.js";

export {
  getStatusBarState,
  isTopEdgeVisible,
  mixWithBlack,
  subscribeStatusBar,
} from "./index.js";
export type { OverlayOptions, StatusBarOptions, StatusBarState } from "./index.js";

/** Mount once near the root. Paints the status bar strip. */
export function IosStatusBarHost({
  baseZIndex,
  fallbackColor,
  height,
  syncThemeColor,
}: StatusBarOptions) {
  useEffect(
    () => mountStatusBar({ baseZIndex, fallbackColor, height, syncThemeColor }),
    [baseZIndex, fallbackColor, height, syncThemeColor],
  );
  return null;
}

/** Declare the status bar color while this component is mounted. */
export function IosStatusBar({ color }: Readonly<{ color: string }>) {
  useEffect(() => setStatusBarColor(color), [color]);
  return null;
}

/** Darken the status bar while `active` is true, matching a dim at `zIndex`. */
export function useIosStatusBarOverlay({
  active,
  element,
  opacity,
  zIndex,
}: Readonly<{
  active: boolean;
  element?: Element | null;
  opacity?: number;
  zIndex: number;
}>) {
  useEffect(() => {
    if (!active) return;
    return pushStatusBarOverlay({ element, opacity, zIndex });
  }, [active, element, opacity, zIndex]);
}
