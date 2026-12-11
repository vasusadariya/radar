"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * One thin green bar at the top of the screen that shows whenever *anything* is
 * happening: a page you clicked is loading, or a button's server action is
 * running. Clicks therefore always get visible feedback within a frame.
 */

let busy = 0;
let navigating = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => busy > 0 || navigating;

export function startBusy() {
  busy++;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    busy = Math.max(0, busy - 1);
    emit();
  };
}

/** Call before router.push() from code, so programmatic navigations show the bar too. */
export function startNavigation() {
  navigating = true;
  emit();
}
function endNavigation() {
  if (!navigating) return;
  navigating = false;
  emit();
}

export function TopProgress() {
  const active = useSyncExternalStore(subscribe, snapshot, () => false);
  const path = usePathname();
  const search = useSearchParams();
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // A navigation finishes when the URL actually changes.
  useEffect(() => endNavigation(), [path, search]);

  // Internal link clicks start the bar immediately (before the router does anything).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
      const url = new URL(href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      startNavigation();
    };
    const onPop = () => startNavigation();
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  // Safety net: never leave the bar stuck if a navigation is cancelled.
  useEffect(() => {
    if (!active || !navigating) return;
    const t = setTimeout(endNavigation, 12_000);
    return () => clearTimeout(t);
  }, [active]);

  useEffect(() => {
    if (active) {
      setVisible(true);
      setWidth(12);
      timer.current = setInterval(() => setWidth((w) => (w < 85 ? w + (90 - w) * 0.08 : w)), 120);
      return () => {
        if (timer.current) clearInterval(timer.current);
      };
    }
    if (!visible) return;
    setWidth(100);
    const t = setTimeout(() => {
      setVisible(false);
      setWidth(0);
    }, 280);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2.5px]"
      style={{ opacity: visible ? 1 : 0, transition: visible ? "none" : "opacity 250ms ease" }}
    >
      <div
        className="progress-bar h-full origin-left rounded-r-full"
        style={{ width: `${width}%`, transition: "width 220ms ease-out" }}
      />
    </div>
  );
}
