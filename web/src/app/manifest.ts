import type { MetadataRoute } from "next";

/** Makes the app installable ("Add to Home screen" / "Install app"). Name per server (APP_NAME). */
export const dynamic = "force-dynamic";

export default function manifest(): MetadataRoute.Manifest {
  const name = process.env.APP_NAME || "HQ";
  return {
    name,
    short_name: name.length > 12 ? name.split(" ")[0]! : name,
    description: "Tasks, habits and reminders. An early version of LifeQuest.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#070a12",
    theme_color: "#070a12",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Add a task", short_name: "Add", url: "/?capture=1", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "All tasks", url: "/tasks", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
