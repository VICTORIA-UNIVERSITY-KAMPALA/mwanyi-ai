import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mwanyi Ai",
    short_name: "Mwanyi",
    description: "Coffee intake, segregated lots and EUDR evidence packs.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6ecd9",
    theme_color: "#241b15",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
