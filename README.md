# ios-safari-status-bar

Tint the iOS Safari 26+ status bar from your page, including dynamic changes such as a modal dim.

## Why

iOS Safari 26 ignores `<meta name="theme-color">`. It colors the status bar from the background of the fixed or sticky element touching the top edge of the page. It also keeps the old color when only that element's color changes, so a status bar that should darken under a modal stays bright.

This package watches what is painted at the top edge (headers, dims, popups), flattens translucent layers into one opaque color, and keeps an invisible strip on top that carries it: `position: fixed` (no layout change), at least 11px tall (Safari ignores 10px or less), `z-index: 2147483647`, `background-clip: text` (no painted pixels) and `pointer-events: none` (taps pass through). The strip is replaced with a new element on every change so Safari samples it again.

> This relies on observed Safari behavior that Apple does not document. Check it on the iOS versions you support.


## Install

```sh
npm install ios-safari-status-bar
```

## React

```tsx
import { IosStatusBar, IosStatusBarHost } from "ios-safari-status-bar/react";

// Once near the root: auto mode. Dims and popups are picked up on their own.
<IosStatusBarHost />

// Optional, on a screen that wants a different color than what is at the top edge.
<IosStatusBar color="#ffffff" />
```

## Without a framework

```js
import { mountStatusBar, setStatusBarColor } from "ios-safari-status-bar";

const stop = mountStatusBar();
const release = setStatusBarColor("#ffffff"); // optional override
```

## API

### `mountStatusBar(options?)` / `<IosStatusBarHost {...options} />`

| Option | Default | |
| --- | --- | --- |
| `fallbackColor` | `#ffffff` | Used when nothing opaque is at the top edge. |
| `height` | `max(11px, env(safe-area-inset-top))` | Strip height. Keep it above 10px. |
| `syncThemeColor` | `true` | Also update `<meta name="theme-color">`. |

### `setStatusBarColor(color)` / `<IosStatusBar color />`

Replaces the detected surface color while mounted. Dims on top are still composited. Latest wins.

### Helpers

- `refreshStatusBar()`: re-read the top edge (scroll, resize, DOM changes already trigger it).
- `resolveStackColor(colors, fallback, base?)`: flatten colors listed frontmost first.
- `readTopEdgeColors(doc?)`: background colors at the top edge, frontmost first.
- `compositeColor(top, bottom)`, `mixWithBlack(color, opacity)`, `parseColor(color)`.
- `getStatusBarState()` / `subscribeStatusBar(listener)`.

## License

MIT
