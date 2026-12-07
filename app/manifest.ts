import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Nómada Logística", short_name: "Nómada", description: "Bodega, Movimientos trans y recuperación de pedidos",
    lang: "es-CO", start_url: "/", scope: "/", display: "standalone", theme_color: "#0b0b0b", background_color: "#0b0b0b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
