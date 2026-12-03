"use client";

import { Button } from "@/components/ui/button";

export function ConnectionNotice({ retry }: { retry?: () => void }) {
  return <section className="route-loading-card" aria-labelledby="connection-notice-title">
    <h2 id="connection-notice-title">No pudimos cargar esta sección</h2>
    <p>Vuelve a intentar para recuperar la conexión.</p>
    <Button type="button" onClick={retry ?? (() => window.location.reload())}>Reintentar</Button>
  </section>;
}
