import { database, demo } from "./store";
import { logisticsData } from "./logistics-store";
import { openCarrierGuides } from "./effi-insights";
import { carrierName, maxIdleDays, monitoredStates } from "./carrier-metrics";

const prefix = "alerta:umbral:";
const memory = globalThis as typeof globalThis & { nomadaIdleLimits?: Map<string, number> };
function demoLimits() { return memory.nomadaIdleLimits ??= new Map<string, number>(); }

export async function monitoredGuides(today: string) {
  return demo ? (await logisticsData([], { guides: true })).guides.filter((g) => g.active && monitoredStates.includes(g.state))
    : openCarrierGuides(today);
}

export async function idleLimits() {
  if (demo) return demoLimits();
  const { rows } = await database().query<{ id: string; days: number }>(
    "select id, (payload->>'days')::integer as days from logistica.sources where starts_with(id,$1)", [prefix]);
  return new Map(rows.map((r) => [r.id.slice(prefix.length), r.days]));
}

export async function saveIdleLimit(carrier: string, days: number, actor: string, today: string) {
  if (!Number.isInteger(days) || days < 1 || days > maxIdleDays) return false;
  const [guides, limits] = await Promise.all([monitoredGuides(today), idleLimits()]);
  if (!limits.has(carrier) && !guides.some((g) => carrierName(g) === carrier)) return false;
  if (demo) { demoLimits().set(carrier, days); return true; }
  const result = await database().query(`with saved as (
    insert into logistica.sources(id,at,status,payload)
    select $1,now(),'ok',jsonb_build_object('days',$2::int)
    from logistica.users where id=$3 and active and (role='administrador' or 'administrador'=any(extra_roles))
    on conflict(id) do update set at=excluded.at,status='ok',payload=excluded.payload returning id)
    insert into logistica.audit(actor,action,target) select $3::uuid::text,'Actualizó umbral sin movimiento',$4 from saved`,
    [prefix + carrier, days, actor, carrier + " · " + days + " días"]);
  return Boolean(result.rowCount);
}
