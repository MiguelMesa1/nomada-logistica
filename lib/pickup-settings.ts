import { database, demo } from "./store";
export type PickupRule = { days: number; cutoff: string };
export const defaultPickupRule: PickupRule = { days: 1, cutoff: "17:00" };
const memory = globalThis as typeof globalThis & { nomadaPickupRules?: Map<string, PickupRule> };
const prefix = "alerta:recogida:";
export async function pickupRules() {
  if (demo) return memory.nomadaPickupRules ??= new Map<string, PickupRule>();
  const { rows } = await database().query<{ id: string; payload: PickupRule }>(
    "select id,payload from logistica.sources where starts_with(id,$1)", [prefix]);
  return new Map(rows.map((r) => [r.id.slice(prefix.length),r.payload]));
}
export async function savePickupRule(carrier: string, rule: PickupRule, actor: string) {
  if (!carrier || carrier.length > 150 || !Number.isInteger(rule.days) || rule.days < 1 || rule.days > 30 ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.cutoff)) return false;
  if (demo) { (await pickupRules()).set(carrier,rule); return true; }
  const result = await database().query(`with saved as (
    insert into logistica.sources(id,at,status,payload) select $1,now(),'ok',$2::jsonb from logistica.users where id=$3 and active and (role='administrador' or 'administrador'=any(extra_roles))
    on conflict(id) do update set at=excluded.at,status='ok',payload=excluded.payload returning id)
    insert into logistica.audit(actor,action,target) select $3::uuid::text,'Actualizó plazo de recogida',$4 from saved`,
    [prefix+carrier,JSON.stringify(rule),actor,carrier]);
  return Boolean(result.rowCount);
}
