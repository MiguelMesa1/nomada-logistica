"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "./ui/button";

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallApp({ withLabel = false }: { withLabel?: boolean }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [help, setHelp] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const update = () => { setPrompt(null); setInstalled(true); setHelp(false); };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", update);
    if (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone) update();
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", update);
    };
  }, []);

  if (installed) return null;
  return <div className="install-control">
    <Button variant="outline" size={withLabel ? "default" : "icon"} aria-label="Instalar Nómada Logística" aria-expanded={help} onClick={async () => {
      if (!prompt) { setHelp((open) => !open); return; }
      try {
        await prompt.prompt();
        if ((await prompt.userChoice).outcome === "accepted") updateInstalled();
      } catch {
        setHelp(true);
      }
      setPrompt(null);
    }}><Download size={18} aria-hidden="true" />{withLabel ? "Instalar aplicación" : null}</Button>
    {help ? <div className="install-help" role="status">
      <strong>Instalar Nómada Logística</strong>
      <p>En Android o PC, usa «Instalar» en el menú del navegador. En iPhone, abre en Safari y pulsa Compartir → Añadir a inicio.</p>
    </div> : null}
  </div>;

  function updateInstalled() {
    setInstalled(true);
    setHelp(false);
  }
}
