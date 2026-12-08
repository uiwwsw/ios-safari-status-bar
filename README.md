# ios-safari-status-bar

Tint the iOS Safari 26+ status bar from your page, including dynamic changes such as a modal dim.

## Why

iOS Safari 26 ignores `<meta name="theme-color">`. It colors the status bar from the background of the fixed or sticky element touching the top edge of the page. It also keeps the old color when only that element's color changes, so a status bar that should darken under a modal stays bright.

This package paints a strip in the status bar area and replaces it with a new element every time the color changes. Safari sees a different top element and samples it again.

> This relies on observed Safari behavior that Apple does not document. Check it on the iOS versions you support.

## Install

```sh
npm install ios-safari-status-bar
```

The package needs `viewport-fit=cover` so the page can draw under the status bar:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

## React

```tsx
import { useState } from "react";
import {
  IosStatusBar,
  IosStatusBarHost,
  useIosStatusBarOverlay,
} from "ios-safari-status-bar/react";

// Once, near the root.
<IosStatusBarHost fallbackColor="#ffffff" />;

// On a screen whose top is a different color.
<IosStatusBar color="#0090e2" />;

// In your modal or bottom sheet backdrop.
function Backdrop({ open }: { open: boolean }) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  useIosStatusBarOverlay({ active: open, element, zIndex: 50, opacity: 0.6 });
  return open ? (
    <div ref={setElement} style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgb(0 0 0 / 60%)" }} />
  ) : null;
}
```

## Without a framework

```ts
import {
  mountStatusBar,
  pushStatusBarOverlay,
  setStatusBarColor,
} from "ios-safari-status-bar";

const unmount = mountStatusBar({ fallbackColor: "#ffffff" });
const releaseColor = setStatusBarColor("#0090e2");

const releaseDim = pushStatusBarOverlay({ element: backdrop, zIndex: 50 });
// when the modal closes
releaseDim();
```

## API

### `mountStatusBar(options?)` / `<IosStatusBarHost {...options} />`

Paints the strip. Mount it once.

| Option | Default | Description |
| --- | --- | --- |
| `fallbackColor` | `#ffffff` | Color when no screen declares one. |
| `height` | `env(safe-area-inset-top)` | CSS length of the strip. |
| `baseZIndex` | `40` | z-index when no dim is open. |
| `syncThemeColor` | `true` | Also update `<meta name="theme-color">` for browsers that still read it. |

### `setStatusBarColor(color)` / `<IosStatusBar color />`

Declares the color of the current screen. The latest declaration wins; releasing it restores the previous one. Use `#hex` or `rgb()` so the dim color can be computed.

### `pushStatusBarOverlay(options)` / `useIosStatusBarOverlay({ active, ...options })`

Darkens the status bar like a dim and raises the strip just above it.

| Option | Default | Description |
| --- | --- | --- |
| `zIndex` | required | z-index of the dim. |
| `opacity` | `0.6` | Black opacity of the dim. |
| `element` | none | The dim element. When given, the status bar is darkened only while it is the first opaque surface at the top edge. Transparent wrappers are skipped, a full-screen popup over the dim keeps the original color, and a sheet removed by drag releases it automatically. |

### Helpers

- `mixWithBlack(color, opacity)`: the color covered by black at `opacity`.
- `isTopEdgeVisible(element)`: whether `element` is the first opaque surface at the top edge.
- `getStatusBarState()` / `subscribeStatusBar(listener)`: read the current strip.

## License

MIT
