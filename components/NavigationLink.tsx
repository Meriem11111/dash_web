"use client";

import Link, { useLinkStatus } from "next/link";
import { useLayoutEffect, useRef, type ComponentProps, type RefObject } from "react";
import NavigationStatus from "@/components/NavigationStatus";

const pendingDestinations = new Set<string>();
type PendingNavigation = { pending: boolean; href: string | null };

function LinkFeedback({ pendingRef }: { pendingRef: RefObject<PendingNavigation> }) {
  const { pending } = useLinkStatus();
  const statusRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const anchor = statusRef.current?.closest("a");
    const href = anchor?.href ?? null;
    pendingRef.current = { pending, href };
    const previousBusy = anchor?.getAttribute("aria-busy");
    if (pending) {
      if (href) pendingDestinations.add(href);
      anchor?.setAttribute("aria-busy", "true");
      anchor?.setAttribute("data-navigation-pending", "");
    }
    return () => {
      pendingRef.current = { pending: false, href };
      if (pending) {
        if (href) pendingDestinations.delete(href);
        if (previousBusy == null) anchor?.removeAttribute("aria-busy");
        else anchor?.setAttribute("aria-busy", previousBusy);
        anchor?.removeAttribute("data-navigation-pending");
      }
    };
  }, [pending, pendingRef]);

  return <NavigationStatus pending={pending} statusRef={statusRef} />;
}

export default function NavigationLink({ children, onNavigate, ...props }: ComponentProps<typeof Link>) {
  const pendingRef = useRef<PendingNavigation>({ pending: false, href: null });

  return <Link {...props} onNavigate={event => {
    // Keep a different destination interruptible; only ignore another attempt at this one.
    const loadingSamePage = typeof props.href === "string" && document.querySelector("[data-route-loading]")
      && new URL(props.href, window.location.href).href === window.location.href;
    const current = pendingRef.current;
    if (current.pending || (current.href && pendingDestinations.has(current.href)) || loadingSamePage) {
      event.preventDefault();
      return;
    }
    onNavigate?.(event);
  }}>
    {children}
    <LinkFeedback pendingRef={pendingRef} />
  </Link>;
}
