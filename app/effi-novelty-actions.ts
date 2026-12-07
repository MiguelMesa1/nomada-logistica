"use server";

import { refresh, updateTag } from "next/cache";
import { effiNoveltyByKey, effiNoveltyCacheTag, effiNoveltyOptions, postEffiNoveltySolution } from "@/lib/effi-insights";
import { canSolveEffiNovelty, effiNoveltyStates, effiSolutionPayload, effiSolutionStates } from "@/lib/effi-novelty";
import { bogotaDate } from "@/lib/format";
import { logisticsProfile } from "@/lib/logistics-auth";
import { canAccess, canManageAssignedCase } from "@/lib/logistics";
import { logisticsRecords } from "@/lib/logistics-store";
import { linkedNoveltyCases } from "@/lib/novelty-management";
import { database, demo } from "@/lib/store";

export type EffiSolutionFeedback = { message: string; ok: boolean };

export async function submitEffiNoveltySolution(key: string, guide: string, count: string, _previous: EffiSolutionFeedback, form: FormData): Promise<EffiSolutionFeedback> {
  const fail = (message: string) => ({ ok: false, message });
  const actor = await logisticsProfile();
  if (!actor || demo || !canAccess(actor.role, "novedades") || !canAccess(actor.role, "pqrs")) return fail("Tu perfil no puede enviar soluciones a Effi.");
  if (typeof key !== "string" || !/^\d{1,13}:\d{1,13}$/.test(key) || typeof guide !== "string" ||
    !guide || guide.length > 20 || typeof count !== "string" || !/^\d{1,13}$/.test(count)) return fail("Identificador de novedad inválido.");
  const today = bogotaDate();
  const details = await Promise.all([
    effiNoveltyByKey(key, guide),
    logisticsRecords(["pqrs"], { guideRefs: [guide] }),
  ]).catch(() => null);
  if (!details) return fail("No se pudo confirmar el caso en Effi. Vuelve a cargar el detalle.");
  const [item, records] = details;
  if (!item || !canSolveEffiNovelty(item) || item.managementCount !== count) return fail("La novedad cambió en Effi. Vuelve a cargar el detalle antes de gestionarla.");
  const local = linkedNoveltyCases(records).get(guide + ":" + key);
  if (local && !canManageAssignedCase(actor, local)) return fail("La novedad está asignada a otra persona.");
  const options = await effiNoveltyOptions(item, today).catch(() => null);
  if (!options) return fail("No se pudieron verificar las soluciones para esta novedad. Intenta de nuevo.");
  const payload = effiSolutionPayload(item, options, form, today);
  if (!payload) return fail("Elige una solución disponible, escribe la descripción obligatoria y revisa los datos de entrega.");

  // Effi creates a new management for every POST. Retain the reservation if its outcome is uncertain.
  const reservation = ["effi:solucion-novedad", item.company, item.id, count].join(":");
  const db = database();
  const reserved = await db.query(
    "insert into logistica.sources(id,at,status) values ($1,now(),'failed') on conflict(id) do nothing returning id",
    [reservation],
  ).catch(() => null);
  if (!reserved) return fail("No se pudo iniciar el envío de forma segura. Intenta de nuevo.");
  if (!reserved.rowCount) return fail("Ya existe un envío para esta versión de la novedad. Revisa el historial de Effi antes de continuar.");

  try {
    const result = await postEffiNoveltySolution(item, payload);
    if (result.rejected) {
      await db.query("delete from logistica.sources where id=$1 and status='failed'", [reservation]);
      return fail("Effi rechazó la gestión. Revisa los datos y el permiso de creación de soluciones de la integración.");
    }
    await db.query(`with confirmed as (
      update logistica.sources set status='ok' where id=$1 returning id
    ) insert into logistica.audit(actor,action,target)
    select $2,'Envió solución a Effi',$3 from confirmed`, [reservation, actor.id, item.id + "-" + result.id]).catch(() => undefined);
    updateTag(effiNoveltyCacheTag);
    refresh();
    return { ok: true, message: ["Solución " + item.id + "-" + result.id + " registrada en Effi.", effiSolutionStates[result.state], effiNoveltyStates[result.noveltyState]].filter(Boolean).join(" · ") };
  } catch {
    updateTag(effiNoveltyCacheTag);
    refresh();
    return fail("Effi no confirmó el envío. Consulta su historial antes de volver a gestionar la novedad.");
  }
}
