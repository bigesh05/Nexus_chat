import type { MetadataRoute } from "next";

// Web app manifest: lets browsers install Nexus Chat as an app.
// The same name, icons and colours are reused if it is later wrapped for the app stores.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Nexus Chat",
    short_name: "Nexus Chat",
    description: "Chat with the support teams of the companies you use.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#020617",
    theme_color: "#020617",
    categories: ["business", "social", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My chats", url: "/dashboard", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Admin dashboard", url: "/admin/dashboard", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
