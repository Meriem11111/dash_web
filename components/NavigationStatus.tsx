"use client";

import { useSyncExternalStore, type Ref } from "react";
import { createPortal } from "react-dom";

const subscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function ProgressLine() {
  const mounted = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
  // Cards can be transformed or clipped; keep the line anchored to the viewport.
  return mounted ? createPortal(<span className="navigation-progress" data-navigation-progress aria-hidden="true" />, document.body) : null;
}

export default function NavigationStatus({ pending, statusRef }: { pending: boolean; statusRef?: Ref<HTMLSpanElement> }) {
  return <>
    <span ref={statusRef} className="sr-only" role="status" aria-live="polite" aria-atomic="true">{pending ? "Loading page…" : ""}</span>
    {pending && <ProgressLine />}
  </>;
}
