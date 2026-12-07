import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./workspace.css";

export const metadata: Metadata = {
  title: "Nómada Logística",
  description: "Portal privado de bodega, seguimiento logístico, Movimientos trans y recuperación",
  icons: { icon: { url: "/nomada-avatar.webp", type: "image/webp" }, apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "Nómada", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#0b0b0b", viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es-CO"><body>{children}</body></html>;
}
