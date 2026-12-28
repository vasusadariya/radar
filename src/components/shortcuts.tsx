"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { startNavigation } from "./progress";

/** Keyboard shortcuts: N = add lead, G then R/P/O/C/S = jump to a page. */
export function Shortcuts() {
  const router = useRouter();
  useEffect(() => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || !t) return;
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const k = e.key.toLowerCase();
      if (Date.now() - g < 800) {
        const to = { r: "/", j: "/jobs", t: "/tracker", p: "/pipeline", o: "/outreach", c: "/capture", s: "/stats" }[k];
        g = 0;
        if (to && to !== location.pathname) {
          e.preventDefault();
          startNavigation();
          router.push(to);
        }
        return;
      }
      if (k === "g") g = Date.now();
      else if (k === "n") {
        e.preventDefault();
        if (location.pathname === "/leads/new") return;
        startNavigation();
        router.push("/leads/new");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return null;
}
