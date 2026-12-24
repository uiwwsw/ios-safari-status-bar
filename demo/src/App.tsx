import { Dialog as HeadlessDialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import * as Radix from "@radix-ui/react-dialog";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Drawer } from "vaul";
import {
  getStatusBarState,
  IosStatusBarHost,
  subscribeStatusBar,
} from "@uiwwsw/ios-safari-status-bar/react";

const MODALS = [
  { id: "overlay", name: "Plain overlay", detail: "a fixed div with rgba(0, 0, 0, 0.5)" },
  { id: "opacity", name: "Opacity overlay", detail: "a black div at opacity 0.5, fading in" },
  { id: "radix", name: "Radix Dialog", detail: "@radix-ui/react-dialog" },
  { id: "vaul", name: "Vaul drawer", detail: "vaul" },
  { id: "headless", name: "Headless UI Dialog", detail: "@headlessui/react" },
  { id: "native", name: "Native dialog", detail: "<dialog>.showModal() with ::backdrop" },
  { id: "popover", name: "Popover", detail: "the popover attribute with ::backdrop" },
] as const;

type ModalId = (typeof MODALS)[number]["id"];

const query = new URLSearchParams(location.search);

function Readout({ sync }: { sync: boolean }) {
  const state = useSyncExternalStore(subscribeStatusBar, getStatusBarState);
  if (!sync) {
    return (
      <p className="readout">
        <span className="swatch swatch-off" aria-hidden="true" />
        <span>Sync is off. Safari keeps the header color when a modal opens.</span>
      </p>
    );
  }
  return (
    <p className="readout">
      <span className="swatch" style={{ backgroundColor: state.color }} aria-hidden="true" />
      <code><span className="visually-hidden">Status bar: </span>{state.color}</code>
      {state.dimmed ? " (dimmed)" : ""}
    </p>
  );
}

function Body({ onClose, title }: { onClose: () => void; title: string }) {
  return (
    <>
      <h2>{title}</h2>
      <p>Look at the top of the screen. The status bar is as dark as the page behind this.</p>
      <button type="button" className="button" onClick={onClose}>
        Close
      </button>
    </>
  );
}

export function App() {
  const [sync, setSync] = useState(query.get("sync") !== "off");
  const [open, setOpen] = useState<ModalId | null>(null);
  const nativeRef = useRef<HTMLDialogElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(null);

  useEffect(() => {
    // `?open=radix` opens one on load, which makes a repeatable check easy.
    const wanted = MODALS.find((modal) => modal.id === query.get("open"));
    if (!wanted) return;
    const timer = setTimeout(() => setOpen(wanted.id), 1200);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const native = nativeRef.current;
    const popover = popoverRef.current;
    if (open === "native" && native && !native.open) native.showModal();
    if (open !== "native" && native?.open) native.close();
    if (popover) {
      const shown = popover.matches(":popover-open");
      if (open === "popover" && !shown) popover.showPopover();
      if (open !== "popover" && shown) popover.hidePopover();
    }
  }, [open]);

  return (
    <>
      {sync ? <IosStatusBarHost /> : null}
      <header className="bar">
        <span className="brand">@uiwwsw/ios-safari-status-bar</span>
        <label className="switch">
          <input type="checkbox" checked={sync} onChange={(event) => setSync(event.target.checked)} />
          Sync
        </label>
      </header>

      <main>
        <div className="comparison">
          <div>
            <h1>Open a modal and look at the top of your phone.</h1>
            <p className="lead">
              iOS Safari 26 colors the status bar from the header and keeps that color while the page
              darkens under a modal. With sync on, the status bar darkens too. Turn it off to compare.
            </p>
            <Readout sync={sync} />
          </div>
          <ul className="list">
            {MODALS.map((modal) => (
              <li key={modal.id}>
                <button type="button" className="row" onClick={() => setOpen(modal.id)}>
                  <span className="row-name">{modal.name}</span>
                  <span className="row-detail">{modal.detail}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <h2>Add it to your app</h2>
        <pre>
          <code>{`npm install @uiwwsw/ios-safari-status-bar`}</code>
        </pre>
        <pre>
          <code>{`import { IosStatusBarHost } from "@uiwwsw/ios-safari-status-bar/react";

// Once, near the root.
<IosStatusBarHost />`}</code>
        </pre>
        <p>
          Nothing else changes. The modals above are the libraries as they ship, with no props or
          wrappers added for this.
        </p>

        <h2>What it does</h2>
        <p>
          It reads what is at the top edge of the page, works out the color you actually see there
          once the dim is on top, and hands that color to Safari through a strip that paints
          nothing. Your header stays visible under it.
        </p>
        <p>
          The effect shows in Safari on iOS 26 or later. On other browsers this page only reports
          the color it would use.
        </p>
        <p>
          <a href="https://github.com/uiwwsw/ios-safari-status-bar">Source and docs on GitHub</a>
        </p>
      </main>

      {open === "overlay" ? (
        <div className="overlay" onClick={close}>
          <div className="panel" onClick={(event) => event.stopPropagation()}>
            <Body title="Plain overlay" onClose={close} />
          </div>
        </div>
      ) : null}

      {open === "opacity" ? (
        <>
          <div className="overlay-opacity" onClick={close} />
          <div className="panel panel-fixed">
            <Body title="Opacity overlay" onClose={close} />
          </div>
        </>
      ) : null}

      <Radix.Root open={open === "radix"} onOpenChange={(next) => !next && close()}>
        <Radix.Portal>
          <Radix.Overlay className="radix-overlay" />
          <Radix.Content className="panel panel-fixed" aria-describedby={undefined}>
            <Radix.Title className="visually-hidden">Radix Dialog</Radix.Title>
            <Body title="Radix Dialog" onClose={close} />
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>

      <Drawer.Root open={open === "vaul"} onOpenChange={(next) => !next && close()}>
        <Drawer.Portal>
          <Drawer.Overlay className="vaul-overlay" />
          <Drawer.Content className="sheet" aria-describedby={undefined}>
            <Drawer.Title className="visually-hidden">Vaul drawer</Drawer.Title>
            <Body title="Vaul drawer" onClose={close} />
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      <HeadlessDialog open={open === "headless"} onClose={close} className="headless">
        <DialogBackdrop transition className="headless-backdrop" />
        <div className="headless-center">
          <DialogPanel className="panel">
            <Body title="Headless UI Dialog" onClose={close} />
          </DialogPanel>
        </div>
      </HeadlessDialog>

      <dialog ref={nativeRef} className="panel native" onClose={close}>
        <Body title="Native dialog" onClose={close} />
      </dialog>

      <div
        ref={popoverRef}
        popover="auto"
        className="panel native"
        onToggle={(event) => event.newState === "closed" && open === "popover" && close()}
      >
        <Body title="Popover" onClose={close} />
      </div>
    </>
  );
}
