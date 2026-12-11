import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Shell } from "@/components/shell";
import { TopProgress } from "@/components/progress";
import { Shortcuts } from "@/components/shortcuts";
import { ThemedToaster } from "@/components/toaster";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Radar", template: "%s · Radar" },
  description: "Personal job-hunt command center",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#08090c" },
  ],
};

// Runs before first paint so there is no light/dark flash.
const themeScript = `try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Suspense>
          <TopProgress />
        </Suspense>
        <Shell>{children}</Shell>
        <Shortcuts />
        <ThemedToaster />
      </body>
    </html>
  );
}
