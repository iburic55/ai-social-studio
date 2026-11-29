import type { MetadataRoute } from "next";

/** Web app manifest → "Install app" / "Add to Home screen" (PWA). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AI Social Studio",
    short_name: "Social Studio",
    description: "Od Instagram brenda do tri gotove objave: AI istraživanje, koncepti, copy, vizuali, QA i kalendar.",
    lang: "hr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0b0c0c",
    theme_color: "#0b0c0c",
    categories: ["productivity", "business", "design"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Nova kampanja", url: "/campaigns/new", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Kalendar objava", url: "/calendar", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Objave", url: "/posts", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
