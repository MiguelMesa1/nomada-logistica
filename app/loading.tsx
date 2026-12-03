import { Brand } from "@/components/brand";

export default function Loading() {
  return <main className="route-loading">
    <div className="route-loading-card">
      <Brand />
      <p role="status">Abriendo tu espacio de trabajo…</p>
      <div className="route-loading-path" aria-hidden="true">
        <span className="route-loading-track" />
      </div>
    </div>
  </main>;
}
