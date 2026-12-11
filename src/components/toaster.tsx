"use client";

import { useEffect, useState } from "react";
import { Toaster } from "sonner";

/** Sonner toasts that follow the app's light/dark toggle (not just the OS setting). */
export function ThemedToaster() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const html = document.documentElement;
    const read = () => setTheme(html.classList.contains("dark") ? "dark" : "light");
    read();
    const obs = new MutationObserver(read);
    obs.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return (
    <Toaster
      position="bottom-right"
      theme={theme}
      richColors
      closeButton
      offset={{ bottom: 24, right: 24 }}
      mobileOffset={{ bottom: 84 }}
      toastOptions={{ className: "!rounded-xl !font-sans" }}
    />
  );
}
