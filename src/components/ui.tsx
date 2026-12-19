"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

export function Spinner({ className = "h-3.5 w-3.5" }: { readonly className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-80 ${className}`}
    />
  );
}

/** A button that swaps its icon for a spinner while `pending`, and keeps its width steady. */
export function Button({
  pending,
  icon,
  children,
  variant = "ghost",
  size,
  className = "",
  ...rest
}: ComponentProps<"button"> & {
  pending?: boolean;
  icon?: ReactNode;
  variant?: "primary" | "accent" | "ghost" | "quiet" | "danger";
  size?: "sm";
}) {
  return (
    <button
      type="button"
      {...rest}
      disabled={pending || rest.disabled}
      aria-busy={pending || undefined}
      className={`btn-${variant} ${size === "sm" ? "btn-sm" : ""} ${className}`}
    >
      {pending ? <Spinner className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} /> : icon}
      {children}
    </button>
  );
}

/**
 * Link for long lists: no eager prefetch (a page of 80 cards used to fire 80+
 * background requests), but it starts loading the moment you hover or touch it,
 * so the click itself still feels instant.
 */
export function QuickLink({ href, onMouseEnter, onTouchStart, onFocus, ...rest }: ComponentProps<typeof Link> & { href: string }) {
  const router = useRouter();
  const warmed = useRef(false);
  const warm = () => {
    if (warmed.current) return;
    warmed.current = true;
    router.prefetch(href);
  };
  return (
    <Link
      href={href}
      prefetch={false}
      onMouseEnter={(e) => {
        warm();
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        warm();
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        warm();
        onFocus?.(e);
      }}
      {...rest}
    />
  );
}

/** Animated count-up for headline numbers. */
export function CountUp({ value, className = "" }: { readonly value: number; readonly className?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value === 0) return setShown(0);
    const start = performance.now();
    const dur = Math.min(900, 300 + value * 25);
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className={`tabular-nums ${className}`}>{shown}</span>;
}
