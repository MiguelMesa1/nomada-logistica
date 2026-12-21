import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { canManageCalcas, type LogisticsProfile } from "./logistics";
import { database, demo } from "./store";

export const maxCalcas = 10_000_000;
export const calcaId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type Calca = { id: string; name: string; reference: string; brand: string; quantity: number; photo_version: string | null };
type Details = Pick<Calca, "name" | "reference" | "brand">;
const local = globalThis as typeof globalThis & { demoCalcas?: Map<string, Calca & { photo: Buffer | null }> };
const fixture = () => local.demoCalcas ??= new Map();
const columns = "id,name,reference,brand,quantity,photo_at::text as photo_version";
const authorized = `select id from logistica.users where id=$1 and active
  and (role in ('administrador','bodega') or extra_roles && array['administrador','bodega']::text[]) for share`;

export function calcaQuantity(value: FormDataEntryValue | null, minimum = 0) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= minimum && amount <= maxCalcas ? amount : null;
}

export async function prepareCalcaPhoto(file: File) {
  if (!file.size || file.size > 4 * 1024 * 1024) return null;
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000, autoOrient: true });
    const { format } = await image.metadata();
    if (!format || !["jpeg", "png", "webp", "heif"].includes(format)) return null;
    const content = await image.resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    return content.length <= 1048576 ? content : null;
  } catch {
    return null;
  }
}

export async function listCalcas(): Promise<Calca[]> {
  if (demo) return [...fixture().values()].map(({ photo, ...item }) => item).sort((a,b) => a.name.localeCompare(b.name, "es-CO"));
  return (await database().query<Calca>(`select ${columns} from logistica.calcas order by lower(name),id`)).rows;
}

export async function calcaPhoto(id: string) {
  if (demo) return fixture().get(id)?.photo ?? null;
  return (await database().query<{ photo: Buffer | null }>("select photo from logistica.calcas where id=$1", [id])).rows[0]?.photo ?? null;
}

export async function saveCalca(actor: LogisticsProfile, id: string | null, details: Details, quantity: number, photo: Buffer | null, expectedQuantity: number | null = null) {
  if (!canManageCalcas(actor.role)) return false;
  if (demo) {
    const old = id ? fixture().get(id) : undefined;
    if (id && !old) return false;
    if (old && expectedQuantity !== null && old.quantity !== expectedQuantity) return false;
    const key = id ?? randomUUID();
    fixture().set(key, { ...details, id: key, quantity: old && expectedQuantity === null ? old.quantity : quantity,
      photo: photo ?? old?.photo ?? null, photo_version: photo ? randomUUID() : old?.photo_version ?? null });
    return true;
  }
  const change = id ? `update logistica.calcas
    set name=$3,reference=$4,brand=$5,photo=coalesce($6::bytea,photo),
      quantity=case when $8::integer is null then quantity else $7::integer end,
      photo_at=case when $6::bytea is null then photo_at else now() end,updated_at=now()
    where id=$2 and ($8::integer is null or quantity=$8) and exists(select 1 from authorized) returning id,quantity`
    : `insert into logistica.calcas(id,name,reference,brand,photo,quantity,photo_at)
    select $2,$3,$4,$5,$6,$7,case when $6::bytea is null then null else now() end from authorized returning id,quantity`;
  const values: (string | Buffer | number | null)[] = [actor.id, id ?? randomUUID(), details.name, details.reference, details.brand, photo];
  values.push(quantity);
  if (id) values.push(expectedQuantity);
  const saved = await database().query(`with authorized as materialized (${authorized}), changed as (${change})
    insert into logistica.audit(actor,action,target)
    select $1::uuid::text,'${id ? "Editó calca" : "Creó calca"}',id::text || ' · Saldo ' || quantity::text from changed`, values);
  return Boolean(saved.rowCount);
}

export async function adjustCalca(actor: LogisticsProfile, id: string, delta: number) {
  if (!canManageCalcas(actor.role) || !Number.isSafeInteger(delta) || !delta || Math.abs(delta) > maxCalcas) return false;
  if (demo) {
    const item = fixture().get(id);
    if (!item || item.quantity + delta < 0 || item.quantity + delta > maxCalcas) return false;
    item.quantity += delta;
    return true;
  }
  const result = await database().query(`with authorized as materialized (${authorized}), changed as (
    update logistica.calcas set quantity=quantity+$3::integer,updated_at=now()
    where id=$2 and quantity+$3::integer between 0 and 10000000
      and exists(select 1 from authorized) returning id,quantity
    ) insert into logistica.audit(actor,action,target)
    select $1::uuid::text,'Ajustó calcas (' || $3::text || ')',id::text || ' · Saldo ' || quantity::text from changed`, [actor.id,id,delta]);
  return Boolean(result.rowCount);
}

export async function removeCalca(actor: LogisticsProfile, id: string, expectedQuantity: number) {
  if (!canManageCalcas(actor.role)) return false;
  if (demo) {
    const item = fixture().get(id);
    return !!item && item.quantity === expectedQuantity && fixture().delete(id);
  }
  const result = await database().query(`with authorized as materialized (${authorized}), removed as (
    delete from logistica.calcas where id=$2 and quantity=$3
      and exists(select 1 from authorized)
    returning id,name,brand,reference,quantity
  ) insert into logistica.audit(actor,action,target)
    select $1::uuid::text,'Eliminó calca',concat_ws(' · ',id::text,name,brand,nullif(reference,''),'Saldo ' || quantity::text)
    from removed`, [actor.id,id,expectedQuantity]);
  return Boolean(result.rowCount);
}
