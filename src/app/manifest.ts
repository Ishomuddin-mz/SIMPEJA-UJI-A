import type { MetadataRoute } from "next";

/** Lets Android install the game on the home screen: full screen and sideways. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SIMPECA",
    short_name: "SIMPECA",
    description: "Petualangan 3D menjawab soal pecahan bersama teman sekelas.",
    lang: "id",
    start_url: "/",
    display: "fullscreen",
    display_override: ["fullscreen", "standalone"],
    orientation: "landscape",
    background_color: "#a9dcf6",
    theme_color: "#1597cf",
    categories: ["games", "education"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
