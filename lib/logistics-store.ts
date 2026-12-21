import { contactLabel, type ShiftItem, type ShiftNoticeType, type ShiftType } from "./shift";
import { destinationCityKeys, destinationKey } from "./destination-coverage";
import { cache } from "react";
import { createHash, randomUUID } from "node:crypto";
import { demoGuidePage, guideDashboardSql, guidePageRequest, guidePageSql, guideRecipientSearchSql, pendingDispatchSql, type GuideModule, type GuidePage } from "./guide-page";
import { addDays, bogotaDate } from "./format";
import { database, demo } from "./store";
import { scheduleEvidenceCleanup, stageEvidence, type Evidence } from "./evidence-storage";
import {
  canManageAssignedCase, guideCounts, guidePhoneSearch, guideRecipientMatches, isNamedTaskAssignee, isOpenManagement, isPendingDispatch, isPriorPendingDispatch, isWarehouseTaskAssignee, matchesCaseSearch, packingErrorFromChange, pendingDispatchReasonType, returnReasonType, taskAssignees, unclassifiedReturn, warehouseErrorReason, workRecordFromRow, workRecordStorageType,
  type Guide, type LogisticsData, type LogisticsProfile, type MasterKey, type Source, type StockItem, type TaskDetails, type WorkRecord, type WorkRecordRow,
} from "./logistics";
import { warehousePlan, warehouseZoneRecordType, type WarehouseZoneEdit } from "./warehouse-plan";
import { warehouseLayout } from "./warehouse-layout";
import { isNoveltyCase, noveltyMarkers } from "./novelty-case";

export type { Evidence } from "./evidence-storage";
type Audit = { actor: string; action: string; target: string; at: string };
type DemoData = LogisticsData & { evidence: Map<string, Evidence>; audit: Audit[]; users: LogisticsProfile[] };

function createDemo(): DemoData {
  const date = bogotaDate();
  const now = new Date().toISOString();
  const cities = ["Medellín", "Cali", "Bogotá", "Bucaramanga", "Soacha", "Pereira"];
  const carriers = ["Inter Rapidísimo", "Coordinadora"];
  const guides: Guide[] = Array.from({ length: 24 }, (_, index) => {
    const day = addDays(date, index < 9 ? 0 : -Math.ceil((index - 8) / 5));
    const state = ["1", "2", "1", index === 11 || index === 19 ? "9" : "3", "4", "1", "5", "2"][index % 8];
    const awaitingPickup = index === 21;
    return { id: "1:1:" + (4200 + index), number: String(240034567800 + index), created: (awaitingPickup ? addDays(date,-8) : day) + "T09:00:00-05:00",
      expectedDelivery: addDays(day, 1), officeSince: state === "9" ? day : undefined,
      shipped: state === "1" ? "" : day, dispatchDate: awaitingPickup ? addDays(date,-8) : state === "1" ? "" : day, final: state === "4" || state === "5" ? day : "",
      city: cities[index % cities.length], origin: "Bogotá", carrier: carriers[index % carriers.length], state, status: "",
      active: true, pending: state === "1", relation: state === "1" && !awaitingPickup ? "" : "RD-" + (850 + index), reference: "RM-" + (2200 + index),
      returnNumber: state === "5" ? String(240034568800 + index) : "", stateSince: day,
      recipient: { name: index % 2 ? "Ana Núñez" : "Samuel Ortiz", phone: String(3005550100 + index), secondPhone: "" } };
  });
  const profiles: LogisticsProfile[] = [
    { id: "demo-administrador", name: "Diana Ruiz", role: "administrador", active: true },
    { id: "demo-bodega", name: "Carlos Gómez", role: "bodega", active: true },
    { id: "demo-pqrs", name: "Mariana Vélez", role: "pqrs", active: true },
    { id: "demo-recuperacion", name: "Julián Pardo", role: "recuperacion", active: true },
  ];
  const entries: Partial<WorkRecord>[] = [
    { type: "tareas", title: "Reponer cajas en estación de empaque", detail: "Verificar niveles de cajas M y L antes de la recogida.", priority: "Alta", due: addDays(date, -1), assigned: "Joan", review: "Bodega", state: "Pendiente" },
    { type: "tareas", title: "Revisar etiquetas y cinta", detail: "Verificar el material disponible para el próximo turno.", priority: "Media", due: date, assigned: "Andrés", review: "Bodega", state: "En proceso" },
    { type: "pqrs", title: "Producto incompleto", detail: "Revisar el contenido de empaque y documentar la solución.", guide: guides[3].id, priority: "Alta", due: addDays(date, 1), state: "Abierto" },
    { type: "oficina", title: "Confirmar retiro en oficina", detail: "Pendiente confirmación con la transportadora.", guide: guides[11].id, state: "En gestión" },
    { type: "cambios", title: "Kit de referencia equivocada", detail: "Motivo del cambio: " + warehouseErrorReason, guide: guides[6].id, state: "Pendiente", review: "Recibido" },
    { type: returnReasonType, title: guides[6].number, guide: guides[6].id, state: warehouseErrorReason },
    { type: "mapa", title: "A-01", detail: "Estantería A · Material de empaque", state: "Ocupada", review: "Zona A" },
    { type: "mapa", title: "A-02", detail: "Estantería A · Etiquetas", state: "Disponible", review: "Zona A" },
    { type: "mapa", title: "B-01", detail: "Estantería B · Despachos", state: "Ocupada", review: "Zona B" },
    { type: "mapa", title: "E-01", detail: "Estación de empaque", state: "Operativa", review: "Empaque" },
    { type: "destinos", title: "Bogotá → Medellín", detail: "Inter Rapidísimo", state: "Con recaudo", due: date, review: "Matriz de demostración" },
    { type: "destinos", title: "Bogotá → Cali", detail: "Coordinadora", state: "Con recaudo", due: date, review: "Matriz de demostración" },
  ];
  const records = entries.map((entry) => ({
    id: randomUUID(), type: "", title: "", state: "", guide: "", detail: "", due: "", priority: "",
    assigned: "", value: 0, review: "", author: "Diana Ruiz", at: now, updated: now, ...entry,
  }));
  const sampleChange = records.find(({ type }) => type === "cambios");
  const sampleError = sampleChange && packingErrorFromChange(sampleChange, warehouseErrorReason, randomUUID());
  if (sampleError) records.push(sampleError);
  return { guides, records, users: profiles, evidence: new Map(), audit: [],
    stock: [
      { id: randomUUID(), name: "Cajas M", unit: "und", quantity: 420, minimum: 150 },
      { id: randomUUID(), name: "Cajas L", unit: "und", quantity: 96, minimum: 120 },
      { id: randomUUID(), name: "Cinta", unit: "rollos", quantity: 58, minimum: 15 },
      { id: randomUUID(), name: "Vinipel", unit: "rollos", quantity: 9, minimum: 12 },
    ],
    effi: { at: now, error: false }, masterSource: { at: now, error: false },
    master: { at: now, rate: "94,2 %", progress: "71 %", goal: "1.560", period: "Mes actual", range: "Ejemplo" },
  };
}

const demoGlobal = globalThis as typeof globalThis & { nomadaLogisticsDemo?: DemoData };
const fixture = () => demoGlobal.nomadaLogisticsDemo ??= createDemo();
const recordColumns = `r.id,r.type,r.title,r.state,r.guide,r.detail,r.due,r.priority,r.assigned,
  r.value::float8 as value,r.review,r.author,r.at,r.updated,(e.record_id is not null) as attachment`;
const recordSource = "from logistica.records r left join logistica.evidence e on e.record_id=r.id";
const selectRecords = `select ${recordColumns} ${recordSource}`;
const isTeamTask = isWarehouseTaskAssignee;

export async function shiftItems(profile: LogisticsProfile, guideRefs?: string[]): Promise<ShiftItem[]> {
  if (guideRefs && (!guideRefs.length || !["administrador", "pqrs"].includes(profile.role))) return [];
  const types: ShiftType[] = guideRefs ? ["pqrs"] : profile.role === "bodega" ? ["tareas"]
    : profile.role === "pqrs" ? ["pqrs", "oficina", "cambios"] : profile.role === "administrador" ? ["pqrs", "oficina", "tareas", "cambios"] : [];
  const allOwners = profile.role === "administrador" || Boolean(guideRefs);
  const closed = ["Resuelto", "Cerrado", "Gestión finalizada", "Completada", "Cancelada", "Aprobado", "Negado"];
  if (demo) {
    const data = fixture();
    return data.records.filter(r => types.includes(r.type as ShiftType) && !closed.includes(r.state) &&
      (allOwners || !r.assigned || r.assigned === profile.id || profile.role === "bodega" && isTeamTask(r)) && (!guideRefs || guideRefs.includes(r.guide))).map(r => {
      const history = data.records.filter(e => e.type === "event:" + r.type && e.title === r.id);
      return { ...r, type: r.type as ShiftType, number: data.guides.find(g => g.id === r.guide)?.number || r.guide,
        lastNote: history[0]?.detail || r.detail, lastAuthor: history[0]?.author || r.author,
        assigneeName: data.users.find(({ id }) => id === r.assigned)?.name,
        contact: history.find(e => e.review === "contacto")?.due || "" };
    });
  }
  const { rows } = await database().query<Omit<ShiftItem, "updated"> & { updated: Date }>(`
    select r.id,r.type,r.title,r.state,r.guide,r.detail,r.due,r.priority,r.assigned,r.review,r.updated,
      coalesce(nullif(g.payload->>'number',''),r.guide) as number,
      coalesce(nullif(n.detail,''),r.detail) as "lastNote", coalesce(n.author,r.author) as "lastAuthor",
      coalesce(c.due,'') as contact, coalesce(u.name,'') as "assigneeName"
    from logistica.records r left join logistica.guides g on g.id=r.guide
    left join logistica.users u on u.id::text=r.assigned
    left join lateral (select e.detail,e.author from logistica.records e where e.type='event:'||r.type
      and e.title=r.id::text order by e.at desc,e.id desc limit 1) n on true
    left join lateral (select e.due from logistica.records e where e.type='event:'||r.type
      and e.title=r.id::text and e.review='contacto' order by e.at desc,e.id desc limit 1) c on true
    where r.type=any($1::text[]) and r.state<>all($2::text[]) and ($3 or r.assigned in ('',$4)
      or (r.type='tareas' and r.review in ('','Bodega') and r.assigned=any($6::text[])))
      and ($5::text[] is null or r.guide=any($5))`, [types, closed, allOwners, profile.id, guideRefs ?? null,
      profile.role === "bodega" ? taskAssignees : []]);
  return rows.map(r => ({ ...r, updated: r.updated.toISOString() }));
}

export async function seenShiftNotices(actor: string, type: ShiftNoticeType, keys: string[]) {
  if (!keys.length) return new Set<string>();
  const storageType = "turno:visto:" + type;
  const rows = demo
    ? fixture().records.filter((r) => r.type === storageType && r.assigned === actor && r.state === "Visto" && keys.includes(r.guide))
    : (await database().query<{ guide: string }>(`
      select guide from logistica.records where type=$1 and assigned=$2 and state='Visto' and guide=any($3::text[])
    `, [storageType, actor, keys])).rows;
  return new Set(rows.map(({ guide }) => guide));
}

export async function saveShiftNotice(id: string, actor: LogisticsProfile, type: ShiftNoticeType, key: string, seen: boolean) {
  const storageType = "turno:visto:" + type;
  const state = seen ? "Visto" : "Pendiente";
  if (demo) {
    const item = fixture().records.find((r) => r.id === id);
    if (item) item.state = state;
    else {
      const at = new Date().toISOString();
      fixture().records.unshift({ id, type: storageType, title: "Aviso de turno", state, guide: key, assigned: actor.id,
        detail: "", due: "", priority: "", review: "", value: 0, author: actor.name, at, updated: at });
    }
    return;
  }
  await database().query(`insert into logistica.records(id,type,title,state,guide,assigned,author)
    values($1,$2,'Aviso de turno',$3,$4,$5,$6) on conflict(id) do update set state=excluded.state,updated=now()`,
    [id, storageType, state, key, actor.id, actor.name]);
}

type DeliveryGuide = Pick<Guide, "active" | "city" | "shipped" | "carrier" | "state" | "final">;

export async function syncedDeliveryGuides(city: string, from: string, to: string): Promise<DeliveryGuide[]> {
  const keys = destinationCityKeys(city);
  if (demo) return fixture().guides.filter((g) => keys.includes(destinationKey(g.city)) && g.hasGuideNumber !== false && g.shipped >= from && g.shipped <= to);
  const { rows } = await database().query<DeliveryGuide>(`
    select true as active, payload->>'city' as city, payload->>'shipped' as shipped,
      coalesce(payload->>'carrier','') as carrier, payload->>'state' as state, payload->>'final' as final
    from logistica.guides
    where payload->'active'='true'::jsonb and payload->'hasGuideNumber' is distinct from 'false'::jsonb
      and payload->>'shipped' between $1 and $2
      and trim(regexp_replace(regexp_replace(normalize(lower(payload->>'city'), NFD),
        '[\u0300-\u036f]', '', 'g'), '[^a-z0-9]+', ' ', 'g'))=any($3::text[])`, [from, to, keys]);
  return rows;
}

export async function logisticsRecords(types: string[], { assigned, guideRefs, recordId, allTasks, excludeNovelty }: {
  assigned?: string; guideRefs?: string[]; recordId?: string; allTasks?: boolean; excludeNovelty?: boolean;
} = {}) {
  if (!types.length) return [];
  const storedTypes = types.map(workRecordStorageType);
  const records = demo ? fixture().records.filter((entry) => storedTypes.includes(entry.type) &&
    (!excludeNovelty || !isNoveltyCase(entry)) &&
    (!assigned || entry.type !== "tareas" || entry.assigned === assigned || isTeamTask(entry)) &&
    (!guideRefs || guideRefs.includes(entry.guide)) && (!recordId || entry.id === recordId || entry.type.startsWith("event:") && entry.title === recordId)) : (await database().query<WorkRecordRow>(selectRecords + `
      where r.type=any($1::text[]) and ($2='' or r.type<>'tareas' or r.assigned=$2 or (r.review in ('','Bodega') and r.assigned=any($6::text[])))
      and ($3::text[] is null or r.guide=any($3)) and ($4='' or r.id::text=$4 or (starts_with(r.type,'event:') and r.title=$4))
      and (r.type<>'pqrs' or not exists(select 1 from unnest($7::text[]) as m(marker) where strpos(r.detail,m.marker)>0))
      order by (r.id::text=$4) desc, r.at desc limit $5`, [storedTypes, assigned ?? "", guideRefs ?? null, recordId ?? "",
    allTasks && storedTypes.length === 1 && storedTypes[0] === "tareas" ? null : 250, taskAssignees, excludeNovelty ? noveltyMarkers : []])).rows;
  return records.map(workRecordFromRow);
}

export async function reportWorkStates(type: "pqrs" | "errores" | "cambios", from: string, to: string) {
  const stored = workRecordStorageType(type);
  if (demo) return fixture().records.filter((r) => {
    const date = bogotaDate(new Date(r.at));
    return r.type === stored && !isNoveltyCase(r) && date >= from && date <= to;
  }).map((r) => ({ estado: r.state }));
  return (await database().query<{ estado: string }>(
    `select state as estado from logistica.records where type=$1 and at >= ($2::date::timestamp at time zone 'America/Bogota')
     and at < (($3::date+1)::timestamp at time zone 'America/Bogota') and
     not exists(select 1 from unnest($4::text[]) as m(marker) where strpos(detail,m.marker)>0)`,
    [stored, from, to, type === "pqrs" ? noveltyMarkers : []])).rows;
}

export async function logisticsAlertCases(refs: string[], title: string) {
  if (!refs.length) return [];
  const unique = [...new Set(refs.filter(Boolean))];
  if (demo) {
    const keys = new Set(unique);
    return fixture().records.filter((record) => record.type === "pqrs" && record.title === title && keys.has(record.guide));
  }
  const { rows } = await database().query<{ id: string; guide: string; title: string; state: string; at: Date; updated: Date }>(`
    select id, guide, title, state, at, updated from logistica.records
    where type='pqrs' and title=$1 and guide=any($2::text[])`, [title, unique]);
  return rows.map((row) => ({ ...row, at: row.at.toISOString(), updated: row.updated.toISOString() }));
}

export async function logisticsNoveltyCases(owner: string, markers: readonly string[]) {
  if (demo) return fixture().records.filter((record) => record.type === "pqrs" && record.assigned === owner && markers.some((marker) => record.detail.includes(marker)));
  return (await database().query<WorkRecordRow>(selectRecords + ` where r.type='pqrs' and r.assigned=$1
    and exists(select 1 from unnest($2::text[]) as m(marker) where strpos(r.detail,m.marker)>0) order by r.at desc`, [owner, markers])).rows.map(workRecordFromRow);
}

export async function logisticsRecipientRefs(search: string, refs?: string[]) {
  if (!search || refs?.length === 0) return new Set<string>();
  const rows = demo ? fixture().guides.filter((guide) =>
    (!refs || refs.includes(guide.id) || refs.includes(guide.number)) && guideRecipientMatches(search, guide.recipient))
    : (await database().query<{ id: string; number: string }>(`
      select id,payload->>'number' as number from logistica.guides
      where ($3::text[] is null or id=any($3) or payload->>'number'=any($3))
        and (${guideRecipientSearchSql("$1", "$2")})
      order by payload->>'created' desc limit 100`,
      [search.toLocaleLowerCase("es-CO").normalize("NFD").replace(/\p{M}/gu, ""), guidePhoneSearch(search), refs ?? null])).rows;
  return new Set(rows.flatMap(({ id, number }) => [id, number]).filter(Boolean));
}

export async function logisticsOfficeCases(owner = "") {
  if (demo) return fixture().records.filter((record) => record.type === "oficina" &&
    isOpenManagement("oficina", record.state) && (!owner || record.assigned === owner))
    .map((record) => ({ ...record, number: fixture().guides.find(({ id }) => id === record.guide)?.number ?? record.guide }));
  const { rows } = await database().query<WorkRecordRow & { number: string }>(`
    select ${recordColumns}, coalesce(nullif(g.payload->>'number',''), r.guide) as number ${recordSource}
    left join logistica.guides g on g.id=r.guide
    where r.type='oficina' and r.state not in ('Gestión finalizada','Cerrado')
      and ($1='' or r.assigned=$1) order by r.updated desc, r.id`, [owner]);
  return rows.map((row) => ({ ...workRecordFromRow(row), number: row.number }));
}

export async function logisticsOfficeGuides() {
  if (demo) return fixture().guides.filter((guide) => guide.active && guide.state === "9");
  const { rows } = await database().query<{ payload: Guide }>(`select payload from logistica.guides
    where payload->'active'='true'::jsonb and payload->>'state'='9' order by payload->>'created' desc, id`);
  return rows.map(({ payload }) => payload);
}

export async function logisticsOfficeAssignments(guideRefs: string[]) {
  if (!guideRefs.length) return [];
  if (demo) {
    const refs = new Set(guideRefs);
    return fixture().records.filter((record) => record.type === "oficina" && refs.has(record.guide));
  }
  return (await database().query<Pick<WorkRecord, "guide" | "title" | "state" | "assigned">>(`select distinct on (guide) guide, title, state, assigned
    from logistica.records where type='oficina' and guide=any($1::text[])
    order by guide, (assigned <> '') desc, at desc`, [[...new Set(guideRefs)]])).rows;
}

export async function logisticsFinishedCases(type: "oficina" | "pqrs", page: number, search: string, markers: readonly string[] = []) {
  const size = 25;
  const offset = (page - 1) * size;
  const states = type === "oficina" ? ["Gestión finalizada", "Cerrado"] : ["Resuelto", "Cerrado"];
  let entries;
  if (demo) {
    const { guides, records } = fixture();
    entries = records.filter((item) => item.type === type && !isOpenManagement(type, item.state) &&
      (!markers.length || markers.some((marker) => item.detail.includes(marker))))
      .map((item) => {
        const guide = guides.find(({ id, number }) => item.guide === id || item.guide === number);
        return { ...item, number: guide?.number ?? item.guide, recipient: guide?.recipient };
      })
      .filter((item) => matchesCaseSearch(search, item.number, item.id, item.guide, item.title, item.detail) ||
        guideRecipientMatches(search, item.recipient))
      .sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id)).slice(offset, offset + size + 1);
  } else {
    const needle = search.toLocaleLowerCase("es-CO").normalize("NFD").replace(/\p{M}/gu, "");
    const { rows } = await database().query<WorkRecordRow & { number: string }>(`
      select ${recordColumns}, coalesce(nullif(g.payload->>'number',''),r.guide) as number ${recordSource}
      left join lateral (
        select payload from logistica.guides where id=r.guide or payload->>'number'=r.guide
        order by (id=r.guide) desc, payload->>'created' desc limit 1
      ) g on true
      where r.type=$1 and r.state=any($2::text[])
        and (cardinality($3::text[])=0 or exists(select 1 from unnest($3::text[]) as m(marker) where strpos(r.detail,m.marker)>0))
        and ($4='' or strpos(regexp_replace(normalize(lower(concat_ws(' ',r.guide,r.title,r.detail,r.id::text,g.payload->>'number')),NFD),
          '[\u0300-\u036f]','','g'),$4)>0 or (${guideRecipientSearchSql("$4", "$5")}))
      order by r.updated desc,r.id limit $6 offset $7`, [type, states, markers, needle, guidePhoneSearch(search), size + 1, offset]);
    entries = rows.map((entry) => ({ ...workRecordFromRow(entry), number: entry.number }));
  }
  return { rows: entries.slice(0, size), hasMore: entries.length > size };
}

export async function claimManagement(id: string, type: "pqrs" | "oficina", actor: LogisticsProfile, openPqrsOnly = false) {
  if (demo) {
    const record = fixture().records.find((item) => item.type === type && item.id === id);
    if (!record || (openPqrsOnly && ["Resuelto", "Cerrado"].includes(record.state)) || record.assigned && record.assigned !== actor.id) return false;
    if (!record.assigned) fixture().audit.unshift({ actor: actor.name, action: "Tomó gestión " + type, target: id, at: new Date().toISOString() });
    record.assigned = actor.id;
    return true;
  }
  const db = database();
  const params = [id, type, actor.id, openPqrsOnly];
  const eligible = "id=$1 and type=$2 and (not $4::boolean or state not in ('Resuelto','Cerrado'))";
  const result = await db.query(`with claimed as (
    update logistica.records set assigned=$3,updated=now() where ${eligible} and assigned='' returning id
  ) insert into logistica.audit(actor,action,target) select $3,'Tomó gestión ' || $2,id::text from claimed`, params);
  return Boolean(result.rowCount || (await db.query(`select 1 from logistica.records where ${eligible} and assigned=$3`, params)).rowCount);
}

export async function logisticsGuidePage(module: GuideModule, date: string, query: URLSearchParams, dispatched: Guide[] = []) {
  const request = guidePageRequest(module, date, query);
  if (demo) {
    const data = fixture();
    const reasons = request.returnReason ? new Map(data.records.filter(({ type }) => type === returnReasonType).map(({ guide, state }) => [guide, state])) : undefined;
    return demoGuidePage(data.guides, request, reasons);
  }
  const { text, values } = guidePageSql(request, dispatched);
  return (await database().query<GuidePage>(text, values)).rows[0];
}

export async function logisticsGuideDashboard(date: string): Promise<Pick<GuidePage, "counts" | "rows">> {
  if (demo) {
    const { guides } = fixture();
    return { counts: guideCounts(guides, date), rows: guides.filter((guide) => isPendingDispatch(guide) && guide.created.slice(0, 10) < date).slice(0, 5) };
  }
  return (await database().query<Pick<GuidePage, "counts" | "rows">>(guideDashboardSql, [date])).rows[0];
}

export async function logisticsGuideById(id: string) {
  if (demo) return fixture().guides.find((guide) => guide.id === id) ?? null;
  const { rows } = await database().query<{ payload: Guide }>("select payload from logistica.guides where id=$1", [id]);
  return rows[0]?.payload ?? null;
}

export async function returnReasonCounts(from: string, to: string) {
  if (demo) {
    const data = fixture();
    const reasons = new Map(data.records.filter(({ type }) => type === returnReasonType).map(({ guide, state }) => [guide, state]));
    const counts = new Map<string, number>();
    for (const guide of data.guides) {
      if (!guide.active || guide.state !== "5" || guide.final < from || guide.final > to) continue;
      const reason = reasons.get(guide.id) || unclassifiedReturn;
      counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
    return [...counts].map(([reason, count]) => ({ reason, count }));
  }
  return (await database().query<{ reason: string; count: number }>(`
    select coalesce(nullif(r.state, ''), $3) as reason, count(*)::int as count
    from logistica.guides g
    left join logistica.records r on r.type=$4 and r.guide=g.id
    where g.payload->'active' = 'true'::jsonb and g.payload->>'state'='5' and g.payload->>'final' between $1 and $2
    group by 1`, [from, to, unclassifiedReturn, returnReasonType])).rows;
}

export async function saveReturnReason(guide: string, reason: string, actor: LogisticsProfile) {
  const state = reason === unclassifiedReturn ? "" : reason;
  if (demo) {
    const data = fixture();
    const match = data.guides.find((item) => item.id === guide && item.active && item.state === "5");
    if (!match) return false;
    const existing = data.records.find((row) => row.type === returnReasonType && row.guide === guide);
    const now = new Date().toISOString();
    if (existing) Object.assign(existing, { state, author: actor.name, updated: now });
    else data.records.unshift({ id: randomUUID(), type: returnReasonType, title: match.number, guide, state,
      detail: "", due: "", priority: "", assigned: "", value: 0, review: "", author: actor.name, at: now, updated: now });
    data.audit.unshift({ actor: actor.name, action: "Registró motivo de devolución", target: guide, at: now });
    return true;
  }
  const id = createHash("sha256").update(returnReasonType + ":" + guide).digest("hex").slice(0, 32);
  return Boolean((await database().query(`with saved as (
    insert into logistica.records as record(id,type,title,state,guide,author)
    select $1,$2,payload->>'number',$3,g.id,$4 from logistica.guides g
    where g.id=$5 and g.payload->'active'='true'::jsonb and g.payload->>'state'='5'
    on conflict(id) do update set state=excluded.state,author=excluded.author,updated=now()
    where record.type=$2 and record.guide=$5
    returning guide
  ) insert into logistica.audit(actor,action,target)
  select $6,'Registró motivo de devolución',guide from saved`, [id, returnReasonType, state, actor.name, guide, actor.id])).rowCount);
}

export async function savePendingDispatchReason(guide: string, reason: string, actor: LogisticsProfile, today: string) {
  if (demo) {
    const data = fixture();
    const match = data.guides.find((item) => item.id === guide && isPriorPendingDispatch(item, today));
    if (!match) return false;
    const existing = data.records.find((row) => row.type === pendingDispatchReasonType && row.guide === guide);
    if (existing?.detail === reason) return true;
    const now = new Date().toISOString();
    if (existing) Object.assign(existing, { detail: reason, author: actor.name, updated: now });
    else data.records.unshift({ id: randomUUID(), type: pendingDispatchReasonType, title: match.number, guide, state: "Pendiente",
      detail: reason, due: "", priority: "", assigned: "", value: 0, review: "", author: actor.name, at: now, updated: now });
    data.audit.unshift({ actor: actor.name, action: "Registró motivo de guía pendiente", target: guide, at: now });
    return true;
  }
  const id = createHash("sha256").update(pendingDispatchReasonType + ":" + guide).digest("hex").slice(0, 32);
  const { rows: [result] } = await database().query<{ allowed: boolean }>(`with snapshot as materialized (
    select id,payload,false as dispatched from logistica.guides where id=$5 for update
  ), eligible as (
    select id,payload from snapshot where ${pendingDispatchSql} and left(payload->>'created',10) < $7
  ), saved as (
    insert into logistica.records as record(id,type,title,state,guide,detail,author)
    select $1,$2,payload->>'number','Pendiente',id,$3,$4 from eligible
    on conflict(id) do update set detail=excluded.detail,author=excluded.author,updated=now()
    where record.type=$2 and record.guide=$5 and record.detail is distinct from excluded.detail
    returning guide
  ), audited as (
    insert into logistica.audit(actor,action,target)
    select $6,'Registró motivo de guía pendiente',guide from saved
  ) select exists(select 1 from eligible) as allowed`, [id, pendingDispatchReasonType, reason, actor.name, guide, actor.id, today]);
  return Boolean(result?.allowed);
}

export const logisticsSources = cache(async () => {
  if (demo) {
    const { effi, masterSource, master } = fixture();
    return { effi, masterSource, master };
  }
  const sources = await database().query<{ id: string; at: Date | null; status: string; payload: MasterKey | null }>(
    "select id, at, status, case when id='master' then payload end as payload from logistica.sources where id in ('effi', 'master')",
  );
  const source = (id: string): Source | null => {
    const row = sources.rows.find((item) => item.id === id);
    return row ? { at: row.at?.toISOString() ?? "", error: row.status === "failed" } : null;
  };
  return { effi: source("effi"), masterSource: source("master"), master: sources.rows.find((row) => row.id === "master")?.payload ?? null };
});

export async function logisticsData(types: string[], options: { guides?: boolean; recentGuides?: boolean; recordGuides?: boolean; stock?: boolean; assigned?: string; guideRefs?: string[]; focus?: string; taskBoard?: boolean; homeSummary?: boolean; excludeNovelty?: boolean } = {}): Promise<LogisticsData> {
  const readRecords = async () => {
    if (options.homeSummary) {
      const groups = await Promise.all(types.map((type) =>
        logisticsRecords([type], { assigned: options.assigned, allTasks: type === "tareas", excludeNovelty: options.excludeNovelty })));
      return groups.flat();
    }
    // Keep case entries available even when their histories contain many notes.
    const separateHistory = types.length === 2 && ["pqrs", "oficina"].includes(types[0]) && types[1] === "event:" + types[0];
    const [recent, focused, primary] = await Promise.all([
      logisticsRecords(options.taskBoard ? ["event:tareas"] : separateHistory ? [types[1]] : types, options),
      options.focus ? logisticsRecords(types, { ...options, excludeNovelty: false, recordId: options.focus }) : [],
      options.taskBoard ? logisticsRecords(["tareas"], { assigned: options.assigned, allTasks: true })
        : separateHistory ? logisticsRecords([types[0]], options) : [],
    ]);
    const seen = new Set([...recent, ...primary].map(({ id }) => id));
    return [...recent, ...primary, ...focused.filter(({ id }) => !seen.has(id))];
  };
  if (demo) {
    const data = fixture();
    const records = await readRecords();
    const refs = options.recordGuides ? new Set(records.map(({ guide }) => guide)) : null;
    return { ...data,
      guides: options.guides || options.recentGuides ? data.guides : refs ? data.guides.filter(({ id }) => refs.has(id)) : [],
      stock: options.stock ? data.stock : [], records,
    };
  }
  const db = database();
  const [guides, records, stock, sources] = await Promise.all([
    options.guides || options.recentGuides ? db.query<{ payload: Guide }>("select payload from logistica.guides order by payload->>'created' desc" + (options.guides ? "" : " limit 100")) : null,
    readRecords(),
    options.stock ? db.query<StockItem>("select id,name,unit,quantity::float8,minimum::float8 from logistica.stock order by name") : null,
    logisticsSources(),
  ]);
  const refs = options.recordGuides && !guides ? [...new Set(records.map(({ guide }) => guide).filter(Boolean))] : [];
  const linked = refs.length ? await db.query<{ payload: Guide }>("select payload from logistica.guides where id=any($1::text[])", [refs]) : null;
  return { guides: (guides ?? linked)?.rows.map((row) => row.payload) ?? [], records, stock: stock?.rows ?? [],
    ...sources };
}

export async function logisticsUsers(includeEmail = false) {
  if (demo) return fixture().users;
  const query = includeEmail
    ? "select profile.*, account.email from logistica.users profile join auth.users account on account.id=profile.id order by profile.name"
    : "select * from logistica.users order by name";
  return (await database().query<LogisticsProfile>(query)).rows;
}

export async function logisticsAudit() {
  if (demo) return fixture().audit.slice(0, 30);
  return (await database().query<Audit>("select actor, action, target, at from logistica.audit order by id desc limit 30")).rows;
}

export async function saveLogybotExchange(actor: LogisticsProfile, topic: string, question: string, answer: string) {
  await database().query(`insert into logistica.records(id,type,title,state,detail,review,assigned,author)
    values($1,'logybot:chat',$2,'Respondida',$3,$4,$5,$6)`, [randomUUID(), topic, question, answer, actor.id, actor.name]);
}

export async function logisticsChatHistory(actor: LogisticsProfile, user: string, page: number) {
  if (actor.role !== "administrador" || demo) return [];
  return (await database().query<Pick<WorkRecord, "id" | "title" | "detail" | "review" | "author" | "at">>(
    `select id,title,detail,review,author,at from logistica.records
    where type='logybot:chat' and ($1='' or assigned=$1) order by at desc,id desc limit 26 offset $2`, [user, (page - 1) * 25],
  )).rows;
}

export async function saveRecord(record: WorkRecord, actor: LogisticsProfile, evidence?: Evidence, changeReason = "") {
  const error = changeReason === warehouseErrorReason ? packingErrorFromChange(record, changeReason, randomUUID()) : null;
  const records = error ? [record, error] : [record];
  if (demo) {
    const data = fixture();
    if (data.records.some(({ id }) => id === record.id)) return;
    data.records.unshift(...records.map((item) => ({ ...item, attachment: item.id === record.id && Boolean(evidence) })));
    if (evidence) data.evidence.set(record.id, evidence);
    data.audit.unshift({ actor: actor.name, action: "Creó " + record.type, target: record.id, at: record.at });
    return;
  }
  const attachment = await stageEvidence(evidence);
  const client = await database().connect();
  try {
    await client.query("begin");
    for (const item of records) {
      const inserted = await client.query("insert into logistica.records(id,type,title,state,guide,detail,due,priority,assigned,value,review,author) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict(id) do nothing",
        [item.id, item.type, item.title, item.state, item.guide, item.detail, item.due, item.priority, item.assigned, item.value, item.review, item.author]);
      if (!inserted.rowCount) {
        await client.query("rollback");
        return;
      }
    }
    if (evidence) await client.query("insert into logistica.evidence(record_id,content_type,object_key,object_url,size_bytes) values($1,$2,$3,$4,$5)", [record.id, ...attachment]);
    await client.query("insert into logistica.audit(actor,action,target) values($1,$2,$3)", [actor.id, "Creó " + record.type, record.id]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

function managementEventId(id: string, type: string, submission?: string): string {
  if (!submission) return randomUUID();
  const hash = createHash("sha256").update(JSON.stringify([id, type, submission])).digest("hex").slice(0, 32);
  return hash.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

export async function changeRecord(id: string, type: string, state: string, note: string, actor: LogisticsProfile, evidence?: Evidence, submission?: string, contact?: string, fromShift = false, taskAssignee?: string) {
  const eventId = managementEventId(id, type, submission);
  const storedType = workRecordStorageType(type);
  const assigned = actor.role === "bodega" ? actor.id : "";
  const closing = ["Cerrado", "Resuelto", "Gestión finalizada", "Completada", "Cancelada", "Aprobado", "Negado"].includes(state);
  const nextContact = closing ? "" : contact;
  const contactNote = contact === undefined || closing ? "" : contact ? "Próximo contacto: " + contactLabel(contact) : "Contacto completado";
  const details = [state, taskAssignee && "Responsable: " + taskAssignee, note, contactNote].filter(Boolean).join(" · ");
  if (demo) {
    const item = fixture().records.find((row) => row.id === id && row.type === storedType &&
      (!assigned || row.assigned === assigned || type === "tareas" && isTeamTask(row) || fromShift && !row.assigned));
    if (!item || !canManageAssignedCase(actor, item)) return false;
    if (fixture().records.some((row) => row.id === eventId && row.title === id && row.type === "event:" + type)) return true;
    if (fromShift && ["Cerrado", "Resuelto", "Gestión finalizada", "Completada", "Cancelada", "Aprobado", "Negado"].includes(item.state)) return false;
    if (fromShift && actor.role !== "administrador" && item.assigned && item.assigned !== actor.id && !(type === "tareas" && isTeamTask(item))) return false;
    if (!state && !note && !evidence && contact === undefined) return true;
    if (fromShift && !item.assigned) item.assigned = actor.id;
    if (taskAssignee) item.assigned = taskAssignee;
    const at = new Date().toISOString();
    if (state) item.state = state;
    item.updated = at;
    fixture().records.unshift({ ...item, id: eventId, type: "event:" + type, title: id, due: nextContact ?? "", review: nextContact === undefined ? "" : "contacto", detail: details, author: actor.name, at, updated: at, attachment: Boolean(evidence) });
    if (evidence) fixture().evidence.set(eventId, evidence);
    fixture().audit.unshift({ actor: actor.name, action: "Cambió " + type, target: id, at });
    return true;
  }
  const attachment = await stageEvidence(evidence);
  const db = database();
  const inserted = await db.query(`with target as (
    select id,guide,state from logistica.records
    where id=$1 and type=$9 and ($4='' or assigned=$4 or ($16 and assigned='')
      or (type='tareas' and review in ('','Bodega') and assigned=any($19::text[])))
      and (not $16 and type not in ('pqrs','oficina') or $17 or assigned in ('',$8)
        or (type='tareas' and review in ('','Bodega') and assigned=any($19::text[])))
      and (not $16 or state not in ('Cerrado','Resuelto','Gestión finalizada','Completada','Cancelada','Aprobado','Negado'))
    for update
  ), event as (
    insert into logistica.records(id,type,title,state,guide,detail,author,review,due)
    select $5,'event:' || $2,id::text,coalesce(nullif($3,''),state),guide,$6,$7,$14,$15 from target
    on conflict(id) do nothing returning id
  ), changed as (
    update logistica.records set state=coalesce(nullif($3,''),state),updated=now(),
      assigned=case when $18<>'' then $18 when $16 and assigned='' then $8 else assigned end
    where id=$1 and exists(select 1 from event) returning id
  ), attached as (
    insert into logistica.evidence(record_id,content_type,object_key,object_url,size_bytes)
    select id,$10,$11,$12,$13 from event where $11::text is not null
  )
  insert into logistica.audit(actor,action,target)
  select $8,'Cambió ' || $2,id::text from changed`, [id, type, state, assigned, eventId, details, actor.name, actor.id, storedType,
    ...attachment, nextContact === undefined ? "" : "contacto", nextContact ?? "", fromShift, actor.role === "administrador", taskAssignee ?? "",
    actor.role === "bodega" ? taskAssignees : []]);
  if (inserted.rowCount) return true;
  return Boolean((await db.query("select 1 from logistica.records where id=$1 and title=$2 and type=$3", [eventId, id, "event:" + type])).rowCount);
}

export async function startManagement(initial: Pick<WorkRecord, "id" | "guide" | "state" | "title" | "detail"> & { type: "pqrs" | "oficina" },
  state: string, note: string, actor: LogisticsProfile, evidence?: Evidence, submission?: string, contact?: string) {
  const { id, guide, type, title, detail } = initial;
  if (demo) {
    const now = new Date().toISOString();
    if (!fixture().records.some((record) => record.id === id)) await saveRecord({ ...initial,
      due: "", priority: "", assigned: actor.id, review: "", author: actor.name, at: now, updated: now, value: 0 }, actor);
    if (!await claimManagement(id, type, actor)) return false;
    return !state && !note && !evidence && contact === undefined || changeRecord(id, type, state, note, actor, evidence, submission, contact);
  }
  const attachment = await stageEvidence(evidence);
  return Boolean((await database().query(`with managed as (
    insert into logistica.records(id,type,title,state,guide,author,detail,assigned)
    values($1,$2,$3,$4,$5,$6,$7,$11)
    on conflict(id) do nothing
    returning id,guide,state
  ), event as (
    insert into logistica.records(id,type,title,state,guide,detail,author,review,due)
    select $8,'event:' || $2,id::text,state,guide,$9,$10,$16,$17 from managed where $9<>'' or $13::text is not null or $16<>'' returning id
  ), attached as (
    insert into logistica.evidence(record_id,content_type,object_key,object_url,size_bytes)
    select id,$12,$13,$14,$15 from event where $13::text is not null
  ) insert into logistica.audit(actor,action,target)
  select $11,'Registró gestión ' || $2,id::text from managed`, [id, type, title, initial.state, guide, actor.name, detail,
    managementEventId(id, type, submission), [state, note, contact ? "Próximo contacto: " + contactLabel(contact) : ""].filter(Boolean).join(" · "), actor.name, actor.id, ...attachment, contact === undefined ? "" : "contacto", contact ?? ""])).rowCount)
    || await claimManagement(id, type, actor) && (!state && !note && !evidence && contact === undefined || await changeRecord(id, type, state, note, actor, evidence, submission, contact));
}

export async function saveTaskDetails(id: string, details: TaskDetails, actor: LogisticsProfile, evidence?: Evidence) {
  const { title, detail, due, priority, assigned, review } = details;
  const owner = actor.role === "bodega" ? actor.id : "";
  const namedAssignee = isNamedTaskAssignee(assigned);
  if (demo) {
    const data = fixture();
    const task = data.records.find((record) => record.id === id && record.type === "tareas" &&
      (!owner || record.assigned === owner || isTeamTask(record)));
    if (!task || (!owner && assigned !== task.assigned && !namedAssignee)) return false;
    const at = new Date().toISOString();
    Object.assign(task, details, { assigned: owner ? task.assigned : assigned, review: owner ? task.review : review, updated: at });
    if (evidence) {
      data.evidence.set(id, evidence);
      task.attachment = true;
    }
    data.audit.unshift({ actor: actor.name, action: "Editó tarea", target: id, at });
    return true;
  }
  const attachment = await stageEvidence(evidence);
  const result = await database().query(`with edited as (
    update logistica.records as task
    set title=$2,detail=$3,due=$4,priority=$5,assigned=case when $7='' then $6 else task.assigned end,
      review=case when $7='' then $14 else task.review end,updated=now()
    where task.id=$1 and task.type='tareas' and ($7='' or task.assigned=$7 or (task.review in ('','Bodega') and task.assigned=any($15::text[])))
      and ($7<>'' or task.assigned=$6 or $13::boolean)
    returning id
  ), attachment as (
    insert into logistica.evidence(record_id,content_type,object_key,object_url,size_bytes)
    select id,$8,$9,$10,$11 from edited where $9::text is not null
    on conflict(record_id) do update set content_type=excluded.content_type,content=null,
      object_key=excluded.object_key,object_url=excluded.object_url,size_bytes=excluded.size_bytes
  )
  insert into logistica.audit(actor,action,target)
  select $12,'Editó tarea',id::text from edited`,
  [id, title, detail, due, priority, assigned, owner, ...attachment, actor.id, namedAssignee, review, taskAssignees]);
  return Boolean(result.rowCount);
}

export async function removeWorkRecord(id: string, type: "tareas" | "pqrs" | "oficina", actor: LogisticsProfile) {
  if (type !== "tareas" && actor.role !== "administrador") return false;
  const owner = type === "tareas" && actor.role === "bodega" ? actor.id : "";
  const action = type === "tareas" ? "Eliminó tarea" : type === "pqrs" ? "Eliminó caso PQRS" : "Eliminó gestión de oficina";
  if (demo) {
    const data = fixture();
    const record = data.records.find((item) => item.id === id && item.type === type && (!owner || item.assigned === owner || isTeamTask(item)));
    if (!record) return false;
    const removed = new Set([id, ...data.records.filter((item) => item.type === "event:" + type && item.title === id).map((item) => item.id)]);
    data.records = data.records.filter((item) => !removed.has(item.id));
    for (const recordId of removed) data.evidence.delete(recordId);
    data.audit.unshift({ actor: actor.name, action, target: id, at: new Date().toISOString() });
    return true;
  }
  const client = await database().connect();
  try {
    await client.query("begin");
    const record = await client.query(`select id from logistica.records where id=$1 and type=$2 and
      ($3='' or assigned=$3 or (review in ('','Bodega') and assigned=any($4::text[]))) for update`, [id, type, owner, taskAssignees]);
    if (!record.rowCount) {
      await client.query("rollback");
      return false;
    }
    await client.query("delete from logistica.evidence where record_id=$1", [id]);
    await client.query("delete from logistica.evidence e using logistica.records r where e.record_id=r.id and r.type=$1 and r.title=$2", ["event:" + type, id]);
    await client.query("delete from logistica.records where type=$1 and title=$2", ["event:" + type, id]);
    await client.query("delete from logistica.records where id=$1", [id]);
    await client.query("insert into logistica.audit(actor,action,target) values($1,$2,$3)", [actor.id, action, id]);
    await client.query("commit");
    scheduleEvidenceCleanup();
    return true;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function saveWarehouseZone(id: string, name: string, products: string, actor: LogisticsProfile) {
  const recordId = createHash("sha256").update("nomada:mapa:zona:" + id).digest("hex").slice(0, 32);
  if (demo) {
    const data = fixture();
    const existing = data.records.find((record) => record.id === recordId);
    const at = new Date().toISOString();
    if (existing) Object.assign(existing, { title: name, detail: products, updated: at });
    else data.records.unshift({
      id: recordId, type: warehouseZoneRecordType, title: name, detail: products, assigned: id, author: actor.name,
      state: "", guide: "", due: "", priority: "", review: "", value: 0, at, updated: at,
    });
    data.audit.unshift({ actor: actor.name, action: "Editó zona de bodega", target: id, at });
    return;
  }
  await database().query(`with saved as (
    insert into logistica.records(id,type,title,state,assigned,detail,author) values($1,$2,$3,'',$4,$5,$6)
    on conflict(id) do update set title=excluded.title,detail=excluded.detail,updated=now() returning assigned
  )
  insert into logistica.audit(actor,action,target)
  select $7,'Editó zona de bodega',assigned from saved`, [recordId, warehouseZoneRecordType, name, id, products, actor.name, actor.id]);
}

export async function logisticsWarehousePlan() {
  const [zones, edits] = await Promise.all([warehouseLayout(), demo
    ? fixture().records.filter(({ type }) => type === warehouseZoneRecordType)
      .map(({ assigned, title, detail }) => ({ id: assigned, name: title, products: detail }))
    : (await database().query<WarehouseZoneEdit>(
      "select assigned as id,title as name,detail as products from logistica.records where type=$1", [warehouseZoneRecordType],
    ).then(({ rows }) => rows))]);
  return warehousePlan(edits, zones);
}

export async function createStockItem(item: StockItem, actor: LogisticsProfile) {
  const reason = "Existencias iniciales";
  if (demo) {
    const data = fixture();
    if (data.stock.some((row) => row.name === item.name)) return false;
    data.stock = [...data.stock, item].sort((first, second) => first.name.localeCompare(second.name, "es-CO"));
    const at = new Date().toISOString();
    data.audit.unshift({ actor: actor.name, action: "Creó insumo", target: item.id, at });
    if (item.quantity > 0) {
      data.records.unshift({
        id: randomUUID(), type: "movimiento", title: item.name, state: "Ingreso", guide: "", detail: reason,
        due: "", priority: "", assigned: item.id, value: item.quantity, review: String(item.quantity),
        author: actor.name, at, updated: at,
      });
    }
    return true;
  }
  return Boolean((await database().query(`with created as (
    insert into logistica.stock(id,name,unit,quantity,minimum) values($1,$2,$3,$4,$5)
    on conflict (name) do nothing returning id,name,quantity
  ), movement as (
    insert into logistica.records(id,type,title,state,detail,assigned,value,review,author)
    select $6,'movimiento',name,'Ingreso',$7,id::text,quantity,quantity::text,$8 from created where quantity > 0
  )
  insert into logistica.audit(actor,action,target) select $9,'Creó insumo',id::text from created`,
  [item.id, item.name, item.unit, item.quantity, item.minimum, randomUUID(), reason, actor.name, actor.id])).rowCount);
}

export async function saveStock(id: string, movement: "Ingreso" | "Egreso", quantity: number, reason: string, actor: LogisticsProfile) {
  const delta = movement === "Egreso" ? -quantity : quantity;
  if (demo) {
    const item = fixture().stock.find((row) => row.id === id);
    if (!item) return false;
    const balance = Math.round((item.quantity + delta) * 100) / 100;
    if (balance < 0 || balance > 9999999999.99) return false;
    item.quantity = balance;
    const at = new Date().toISOString();
    await saveRecord({ id: randomUUID(), type: "movimiento", title: item.name, state: movement, guide: "", detail: reason,
      due: "", priority: "", assigned: id, value: delta, review: String(item.quantity), author: actor.name, at, updated: at }, actor);
    return true;
  }
  return Boolean((await database().query(`with changed as (
    update logistica.stock set quantity=quantity+$2::numeric
    where id=$1 and quantity+$2::numeric between 0 and 9999999999.99
    returning id,name,quantity
  ), movement as (
    insert into logistica.records(id,type,title,state,detail,assigned,value,review,author)
    select $3,'movimiento',name,$4,$5,id::text,$2,quantity::text,$6 from changed returning id
  )
  insert into logistica.audit(actor,action,target) select $7,'Movimiento de insumos',id::text from movement`,
  [id, delta, randomUUID(), movement, reason, actor.name, actor.id])).rowCount);
}

export async function editStockItem(id: string, name: string, unit: string, actor: LogisticsProfile): Promise<"saved" | "duplicate" | "missing"> {
  if (demo) {
    const data = fixture();
    const item = data.stock.find((row) => row.id === id);
    if (!item) return "missing";
    if (data.stock.some((row) => row.id !== id && row.name === name)) return "duplicate";
    item.name = name;
    item.unit = unit;
    data.stock.sort((first, second) => first.name.localeCompare(second.name, "es-CO"));
    data.audit.unshift({ actor: actor.name, action: "Editó insumo", target: id + " · " + name + " · " + unit, at: new Date().toISOString() });
    return "saved";
  }
  try {
    const result = await database().query(`with changed as (
      update logistica.stock set name=$2,unit=$3 where id=$1 returning id,name,unit
    ) insert into logistica.audit(actor,action,target)
    select $4,'Editó insumo',id::text || ' · ' || name || ' · ' || unit from changed`, [id, name, unit, actor.id]);
    return result.rowCount ? "saved" : "missing";
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "23505") return "duplicate";
    throw error;
  }
}

export async function removeStockItem(id: string, name: string, unit: string, balance: string, actor: LogisticsProfile) {
  if (demo) {
    const data = fixture();
    const item = data.stock.find((row) => row.id === id && row.name === name && row.unit === unit && row.quantity === Number(balance));
    if (!item) return false;
    data.stock = data.stock.filter((row) => row.id !== id);
    data.audit.unshift({ actor: actor.name, action: "Eliminó insumo", target: id + " · " + item.name + " · Saldo: " + item.quantity + " " + item.unit, at: new Date().toISOString() });
    return true;
  }
  return Boolean((await database().query(`with removed as (
    delete from logistica.stock where id=$1 and name=$2 and unit=$3 and quantity=$4::numeric
    returning id,name,quantity,unit
  ) insert into logistica.audit(actor,action,target)
  select $5,'Eliminó insumo',id::text || ' · ' || name || ' · Saldo: ' || quantity::text || ' ' || unit from removed`,
  [id, name, unit, balance, actor.id])).rowCount);
}

export async function changeUser(id: string, name: string, access: { role: LogisticsProfile["role"]; extraRoles: LogisticsProfile["role"][] }, active: boolean, actor: LogisticsProfile) {
  return Boolean((await database().query(`with authorized as materialized (
    select id from logistica.users where id=$5::uuid and active and (role='administrador' or 'administrador'=any(extra_roles)) for update
  ), changed as (
    insert into logistica.users as account(id,name,role,active,extra_roles)
    select $1::uuid,$2,$3::text,$4::boolean,$6::text[] from authorized
    where $1::uuid<>authorized.id or ($4::boolean and ($3='administrador' or 'administrador'=any($6::text[])))
    on conflict(id) do update set name=excluded.name,role=excluded.role,active=excluded.active,extra_roles=excluded.extra_roles
    where not account.self_managed or account.id=$5::uuid
    returning id
  ) insert into logistica.audit(actor,action,target) select $5::uuid::text,'Actualizó acceso',id::text from changed`,
    [id, name, access.role, active, actor.id, access.extraRoles])).rowCount);
}

export async function getEvidence(id: string) {
  if (demo) {
    const record = fixture().records.find((row) => row.id === id);
    const file = fixture().evidence.get(id);
    return record && file ? { ...file, object_key: null, type: record.type, assigned: record.assigned, review: record.review } : null;
  }
  return (await database().query<{ content_type: string; content: Buffer | null; object_key: string | null; type: string; assigned: string; review: string }>(
    "select e.content_type,e.content,e.object_key,r.type,r.assigned,r.review from logistica.evidence e join logistica.records r on r.id=e.record_id where e.record_id=$1", [id],
  )).rows[0] ?? null;
}
