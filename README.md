# @uiwwsw/ios-safari-status-bar

Open a modal in iOS Safari 26 and the page darkens, but the status bar keeps the color of your header. Add one line and it darkens with the page. Safari also refreshes the top and bottom dim colors after scrolling with an overlay open.

```tsx
<IosStatusBarHost />
```

It works with the modal you already have. Nothing is wrapped and no props are added. Checked in Safari on the iOS 27 simulator with:

- Radix Dialog (`@radix-ui/react-dialog`, which shadcn/ui builds on)
- Vaul drawers
- Headless UI Dialog
- the native `<dialog>` and the `popover` attribute, with their `::backdrop`
- a plain fixed overlay, with an alpha color or with `opacity`

[Try the demo on an iPhone](https://ios-safari-status-bar.vercel.app/): open each modal with sync on and off. The source is in [`demo/`](demo).

## Why the status bar stays bright

iOS Safari 26 ignores `<meta name="theme-color">`. It colors the status bar from the `background-color` of the fixed or sticky element at the top edge of the page. A translucent full-screen layer (a modal dim) and the `::backdrop` of a `<dialog>` count as dimming layers there: Safari keeps the color it already had.

The bottom toolbar uses its own bottom-edge color, including opacity overlays. `viewport-fit=cover` is recommended; the actual tint is controlled by Safari.

## What this does

It reads what is at the top edge (headers, dims, dialogs, popovers), flattens the translucent layers into the one color you see there, and keeps a strip on top that carries it. Safari reads the CSS value, not the painted pixels, so the strip uses `background-clip: text` and covers nothing. Your header shows through as it is.

- Dims with an alpha color (`rgba(0, 0, 0, 0.6)`) and dims with `opacity`, on the layer or an ancestor.
- Modal `<dialog>` and popover backdrops. They sit above every `z-index`, so while one is open the strip joins the top layer as a manual popover.
- The page behind a modal is still read when the modal hides it from hit testing (`inert`, or `pointer-events: none` on `body`).
- Fades. While a transition or a finite animation runs, the top edge is read every frame, including opacity changes on native backdrops. Safari controls when those colors appear in its browser chrome.

The strip is `position: fixed` (no layout change), at least 11px tall and as wide as the viewport (Safari skips anything 10px or less, or narrower than 90% of the viewport), `z-index: 2147483647` and `pointer-events: none` (taps pass through). It is replaced with a new element on every change so Safari samples it again.

## Limits

- A dim that itself has `pointer-events: none` is not seen, because the browser leaves it out of hit testing.
- The color is read at the horizontal center of the top edge.
- This relies on Safari behavior that Apple does not document. Check it on the iOS versions you support.

## Install

```sh
npm install @uiwwsw/ios-safari-status-bar
```

## React

```tsx
import { IosStatusBar, IosStatusBarHost } from "@uiwwsw/ios-safari-status-bar/react";

// Once near the root: auto mode. Dims and popups are picked up on their own.
<IosStatusBarHost />

// Optional, on a screen that wants a different color than what is at the top edge.
<IosStatusBar color="#ffffff" />
```

## Without a framework

```js
import { mountStatusBar, setStatusBarColor } from "@uiwwsw/ios-safari-status-bar";

const stop = mountStatusBar();
const release = setStatusBarColor("#ffffff"); // optional override
```

## Migration from unscoped package

If you were using the unscoped `ios-safari-status-bar` package, switch to the scoped name when it is published:

```sh
npm install @uiwwsw/ios-safari-status-bar && npm uninstall ios-safari-status-bar
```

Then update your imports:

```diff
-import { IosStatusBarHost } from "ios-safari-status-bar/react";
+import { IosStatusBarHost } from "@uiwwsw/ios-safari-status-bar/react";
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
