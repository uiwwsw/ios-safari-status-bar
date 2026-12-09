# ios-safari-status-bar

Tint the iOS Safari 26+ status bar from your page, including dynamic changes such as a modal dim.

## Why

iOS Safari 26 ignores `<meta name="theme-color">`. It colors the status bar from the `background-color` of the fixed or sticky element at the top edge of the page. A translucent full-screen layer (a modal dim) and the `::backdrop` of a `<dialog>` count as dimming layers there: Safari keeps the color it already had, so the status bar stays bright while the page under it darkens.

This package reads what is at the top edge (headers, dims, dialogs, popovers), flattens the translucent layers into one opaque color, and keeps a strip on top that carries it. Safari reads the CSS value, not the painted pixels, so the strip uses `background-clip: text` and covers nothing: the page shows through as it is, with no screenshot or copy of the content.

What it handles:

- Dims with an alpha color (`rgba(0, 0, 0, 0.6)`) and dims with `opacity`, on the layer or an ancestor.
- Modal `<dialog>` and popover backdrops. They sit above every `z-index`, so while one is open the strip joins the top layer as a manual popover. The page behind a modal dialog is still read although the dialog makes it inert.
- Fades. While a transition or a finite animation runs, the top edge is read every frame, so the status bar darkens along with the dim.

The strip is `position: fixed` (no layout change), at least 11px tall and as wide as the viewport (Safari skips anything 10px or less, or narrower than 90% of the viewport), `z-index: 2147483647` and `pointer-events: none` (taps pass through). It is replaced with a new element on every change so Safari samples it again.

Limits:

- A dim with `pointer-events: none` is not seen, because the browser leaves it out of hit testing.
- The color is read at the horizontal center of the top edge.
- This relies on Safari behavior that Apple does not document. It was checked in Safari on the iOS 27 simulator; check it on the iOS versions you support.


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
- `withOpacity(color, opacity)`: fold an element opacity into the color alpha.
- `compositeColor(top, bottom)`, `mixWithBlack(color, opacity)`, `parseColor(color)`.
- `getStatusBarState()` / `subscribeStatusBar(listener)`.

## License

MIT
