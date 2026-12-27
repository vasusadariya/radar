import type { MetadataRoute } from "next";

/** Lets you "Add to Home Screen" — needed for job alerts on iPhone, nicer everywhere. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Radar — job alerts",
    short_name: "Radar",
    start_url: "/jobs",
    display: "standalone",
    background_color: "#08090c",
    theme_color: "#08090c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
