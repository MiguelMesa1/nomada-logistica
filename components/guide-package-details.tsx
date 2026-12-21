import { PackageOpen } from "lucide-react";
import { effiGuidePackage, effiRemissionPackage } from "@/lib/effi-insights";
import type { GuidePackageInfo } from "@/lib/effi-guide-detail";
import type { Guide } from "@/lib/logistics";
import { number } from "@/lib/format";
import { demo } from "@/lib/store";

export async function GuidePackageDetails({ guide, initial }: { guide: Guide; initial?: GuidePackageInfo | null }) {
  const info = demo ? null : initial === undefined ? await effiGuidePackage(guide.id).catch(() => null) : initial;
  const reference = info?.remission;
  const remission = reference ? await effiRemissionPackage(reference).catch(() => null) : null;
  const recipient = info?.recipient || guide.recipient?.name;
  const document = remission?.number || reference?.number || (!info ? guide.reference : "");
  return <section className="guide-package-details" aria-label="Datos del paquete">
    <h3><PackageOpen size={19} aria-hidden="true" /> Datos del paquete</h3>
    <dl className="guide-meta">
      <div><dt>{!recipient && remission?.customer ? "Cliente de la remisión" : "Destinatario"}</dt><dd>{recipient || remission?.customer || "Sin dato"}</dd></div>
      <div><dt>{!info && document ? "Documento de referencia" : "Remisión"}</dt><dd>{document || (info ? "Sin remisión vinculada" : "Sin confirmar")}</dd></div>
      <div><dt>Contenido declarado en la guía</dt><dd>{info?.content || "Sin dato"}</dd></div>
    </dl>
    {remission?.items.length ? <>
      <h4>Artículos de la remisión</h4>
      <ul className="guide-package-items">{remission.items.map((item, index) => <li key={index}>
        <div><strong>{item.description || item.reference}</strong>{item.reference && item.description ? <small>Ref. {item.reference}</small> : null}</div>
        <span className="guide-package-quantity" aria-label={item.quantity ? "Cantidad " + item.quantity : "Cantidad sin dato"}>{item.quantity ? number(Number(item.quantity)) : "—"}</span>
      </li>)}</ul>
    </> : reference ? <p className="muted">{remission ? "La remisión no tiene artículos informados." : "No se pudo consultar el detalle de la remisión en Effi."}</p> : null}
    {!info ? <p className="muted">{demo ? "Datos de demostración." : "Effi no confirmó los datos del paquete. Vuelve a abrir la guía para consultarlos."}</p> : null}
  </section>;
}
