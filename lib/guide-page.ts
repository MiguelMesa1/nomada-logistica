import { guideCounts, guideDispatchDate, guideState, guideStatus, internalCarrierPattern, internalDispatchedStatus, isLocalDispatch, isPendingDispatch, isReturnReason, localDispatchPattern, returnReasonType, unclassifiedReturn, type Guide } from "./logistics.ts";
import { guidePhoneSearch, guideRecipientMatches, guideRemissionNumber } from "./logistics.ts";

export const guideModules = ["guias", "seguimiento", "novedades", "devoluciones"] as const;
export type GuideModule = typeof guideModules[number];
const guidePageSize = 50;
const groupCounts = {
  creadas: "created", despachadas: "shipped", pendientes: "today", arrastre: "backlog",
} as const;
type GuideGroup = keyof typeof groupCounts;
type GuideCounts = ReturnType<typeof guideCounts>;

export const guideStatusOptions = { ...guideStatus, [internalDispatchedStatus]: "Despachado", "sin-estado": "Sin estado global" };
export const guideStatusFilter = (value: string | null) => value && Object.hasOwn(guideStatusOptions, value) ? value : "";

export type GuidePage = {
  counts: GuideCounts;
  available: number;
  total: number;
  page: number;
  pages: number;
  rows: Guide[];
  cities: string[];
  carriers: string[];
  selected: Guide | null;
  matches: Guide[];
};

export function guidePageRequest(module: GuideModule, date: string, query: URLSearchParams) {
  const group = query.get("estado") ?? "";
  const page = Number(query.get("pagina"));
  const month = query.get("periodo") ?? "";
  const reason = query.get("motivo") ?? "";
  return {
    module, date, group: Object.hasOwn(groupCounts, group) ? group as GuideGroup : "",
    search: query.get("buscar")?.trim().toLocaleLowerCase("es-CO") ?? "",
    city: query.get("ciudad") ?? "", carrier: query.get("transportadora") ?? "", created: query.get("fecha") ?? "",
    guideStatus: module === "guias" ? guideStatusFilter(query.get("estadoGuia")) : "",
    exclude: query.has("excluir"), selectedId: query.get("guia") ?? "",
    returnMonth: module === "devoluciones" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(month) && month <= date.slice(0, 7) ? month : "",
    returnReason: module === "devoluciones" && (isReturnReason(reason) || reason === unclassifiedReturn) ? reason : "",
    page: Number.isSafeInteger(page) && page > 0 ? Math.min(page, 2_147_483_647) : 1,
  } as const;
}

type GuidePageRequest = ReturnType<typeof guidePageRequest>;
const moduleState = { novedades: "3", devoluciones: "5" } as const;

export function demoGuidePage(guides: Guide[], request: GuidePageRequest, reasons = new Map<string, string>()): GuidePage {
  const { module, date, group, search, city, carrier, created, exclude, selectedId, returnMonth, returnReason, guideStatus } = request;
  const state = module === "novedades" || module === "devoluciones" ? moduleState[module] : "";
  const availableGuides = module === "guias" ? guides.filter((guide) => guide.active) : guides;
  const scoped = availableGuides.filter((guide) => {
    if (state && (guide.state !== state || !guide.active)) return false;
    const boardState = isLocalDispatch(guide.city) ? internalDispatchedStatus : guideState(guide);
    if (guideStatus && (!guide.active || (boardState || "sin-estado") !== guideStatus)) return false;
    if (returnMonth && (!guide.final.startsWith(returnMonth + "-") || guide.final > date)) return false;
    if (returnReason && (reasons.get(guide.id) || unclassifiedReturn) !== returnReason) return false;
    if ((city && city !== guide.city) || (carrier && carrier !== guide.carrier)) return false;
    if (created && !guide.created.startsWith(created)) return false;
    if (exclude && isLocalDispatch(guide.city)) return false;
    return !search || module === "seguimiento" ||
      [guide.number, guide.id, guide.reference, guideRemissionNumber(guide), guide.returnNumber].join(" ").toLocaleLowerCase("es-CO").includes(search);
  });
  const counts = guideCounts(scoped, date);
  const filtered = scoped.filter((guide) => {
    if (!group) return true;
    if (!guide.active) return false;
    if (group === "creadas") return guide.created.startsWith(date);
    if (group === "despachadas") return guideDispatchDate(guide) === date;
    return isPendingDispatch(guide) && (group === "pendientes" ? guide.created.startsWith(date) : guide.created.slice(0, 10) < date);
  }).sort((a, b) => a.created === b.created ? (a.id > b.id ? -1 : 1) : a.created > b.created ? -1 : 1);
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / guidePageSize));
  const page = Math.min(request.page, pages);
  const matches = module === "seguimiento" && search
    ? guides.filter((guide) => [guide.number, guide.id, guide.reference, guide.returnNumber].some((value) => value.toLocaleLowerCase("es-CO") === search))
    : [];
  const hits = matches.length ? matches : module === "seguimiento" && search
    ? guides.filter((guide) => guideRecipientMatches(search, guide.recipient)).slice(0, 25) : [];
  return {
    counts, available: scoped.length, total, page, pages,
    rows: filtered.slice((page - 1) * guidePageSize, page * guidePageSize),
    cities: [...new Set(availableGuides.map((guide) => guide.city).filter(Boolean))].sort(),
    carriers: [...new Set(availableGuides.map((guide) => guide.carrier).filter(Boolean))].sort(),
    selected: availableGuides.find((guide) => guide.id === selectedId) ?? (hits.length === 1 ? hits[0] : null), matches: hits,
  };
}

const active = `payload->'active' = 'true'::jsonb`;
const guideField = (name: string) => `btrim(coalesce(payload->>'${name}', ''))`;
const normalizedField = (name: string) => `regexp_replace(normalize(lower(${guideField(name)}), NFD), '[\u0300-\u036f]', '', 'g')`;
export const guideRecipientSearchSql = (term: string, phone: string) =>
  `case when ${phone}::text <> '' then
    strpos(regexp_replace(coalesce(payload#>>'{recipient,phone}',''), '[^0-9]','','g'), ${phone}) > 0
    or strpos(regexp_replace(coalesce(payload#>>'{recipient,secondPhone}',''), '[^0-9]','','g'), ${phone}) > 0
  else strpos(regexp_replace(normalize(lower(coalesce(payload#>>'{recipient,name}','')),NFD), '[\u0300-\u036f]','','g'), ${term}) > 0 end`;
const localDispatch = `${normalizedField("city")} ~ '${localDispatchPattern}'`;
const internalCarrier = `${normalizedField("carrier")} ~ '${internalCarrierPattern}'`;
export const pendingDispatchSql = `${active} and ${guideField("number")} <> '' and ${guideField("carrier")} <> ''
  and (payload->'hasGuideNumber') is distinct from 'false'::jsonb
  and ${guideField("state")} <> '4'
  and not (${internalCarrier})
  and ${guideField("relation")} = '' and ${guideField("dispatchDate")} = '' and not dispatched
  and not (${localDispatch} and ${guideField("shipped")} <> '')`;
const buckets = {
  creadas: `${active} and left(payload->>'created', 10) = $1`,
  despachadas: `${active} and dispatched`,
  pendientes: `${pendingDispatchSql} and left(payload->>'created', 10) = $1`,
  arrastre: `${pendingDispatchSql} and left(payload->>'created', 10) < $1`,
} as const;

export const guideDashboardSql = `with snapshot as not materialized (
  select id, payload, false as dispatched from logistica.guides
)
select jsonb_build_object(
  'created', count(*) filter (where ${buckets.creadas}),
  'shipped', count(*) filter (where ${active} and case when ${localDispatch}
    then ${guideField("shipped")} else ${guideField("dispatchDate")} end = $1),
  'today', count(*) filter (where ${buckets.pendientes}),
  'backlog', count(*) filter (where ${buckets.arrastre})
) as counts, coalesce((
  select jsonb_agg(backlog.payload order by backlog.created desc, backlog.id desc)
  from (select id, payload, payload->>'created' as created from snapshot
    where ${buckets.arrastre} order by created desc, id desc limit 5) backlog
), '[]'::jsonb) as rows from snapshot`;

export function guidePageSql(request: GuidePageRequest, dispatched: Guide[] = []) {
  const { module, date, group, city, carrier, created, exclude, search, selectedId, returnMonth, returnReason, guideStatus } = request;
  const values: (string | number)[] = [date, request.page, guidePageSize, selectedId, JSON.stringify(dispatched)];
  const where: string[] = [];
  const bind = (value: string) => "$" + values.push(value);
  if (module === "guias") where.push(active);
  if (module === "novedades" || module === "devoluciones") {
    where.push(active, `payload->>'state' = ${bind(moduleState[module])}`);
  }
  if (guideStatus === "sin-estado") where.push(active, `coalesce(payload->>'state', '') = ''`, `not (${internalCarrier} or ${localDispatch})`);
  else if (guideStatus === internalDispatchedStatus) where.push(active, `(${localDispatch} or (coalesce(payload->>'state', '') = '' and ${internalCarrier}))`);
  else if (guideStatus) where.push(active, `payload->>'state' = ${bind(guideStatus)}`, `not (${localDispatch})`);
  if (returnMonth) where.push(`starts_with(payload->>'final', ${bind(returnMonth + "-")}) and payload->>'final' <= $1`);
  if (returnReason) {
    const reason = returnReason === unclassifiedReturn ? "r.state <> ''" : `r.state = ${bind(returnReason)}`;
    where.push(`${returnReason === unclassifiedReturn ? "not " : ""}exists (
      select 1 from logistica.records r where r.type = '${returnReasonType}' and r.guide = available_guides.id and ${reason}
    )`);
  }
  if (city) where.push(`payload->>'city' = ${bind(city)}`);
  if (carrier) where.push(`payload->>'carrier' = ${bind(carrier)}`);
  if (created) where.push(`starts_with(payload->>'created', ${bind(created)})`);
  if (exclude) {
    where.push(`not (${localDispatch})`);
  }
  if (search && module !== "seguimiento") where.push(`strpos(lower(concat_ws(' ', payload->>'number', id, payload->>'reference', payload->>'remissionNumber', replace(payload->>'reference',' ','-'), payload->>'returnNumber')), ${bind(search)}) > 0`);
  const tracking = module === "seguimiento" && search ? bind(search) : "";
  const recipient = tracking ? guideRecipientSearchSql(bind(search.normalize("NFD").replace(/\p{M}/gu, "")), bind(guidePhoneSearch(search))) : "";
  const exact = tracking ? `${tracking} in (lower(payload->>'number'),lower(id),lower(payload->>'reference'),lower(payload->>'returnNumber'))` : "";
  const observedState = "case when payload ? 'stateSince' or observed is null then payload else payload || jsonb_build_object('stateSince',observed,'stateSinceEstimated',true) end";
  const selected = `(select ${observedState} from available_guides where id = $4${module === "guias" ? " and " + active : ""})`;
  const countColumn = group ? '"' + groupCounts[group] + '"' : "available";
  return {
    values,
    text: `with live as (
      select guide->>'id' as id, guide as payload from jsonb_array_elements($5::jsonb) as rows(guide)
    ), available_guides as not materialized (
      select live.id, live.payload, true as dispatched, case when g.payload->>'state'=live.payload->>'state' then
        coalesce(g.payload->>'stateSince',to_char(g.updated at time zone 'America/Bogota','YYYY-MM-DD')) end as observed
      from live left join logistica.guides g on g.id=live.id
      union all
      select g.id, g.payload, false as dispatched, to_char(g.updated at time zone 'America/Bogota','YYYY-MM-DD') as observed from logistica.guides g
      where not exists (select 1 from live where live.id = g.id)
    ), scoped as not materialized (
      select id, payload, dispatched, observed from available_guides ${where.length ? "where " + where.join(" and ") : ""}
    ), counts as (
      select count(*)::int as available,
        count(*) filter (where ${buckets.creadas})::int as created,
        count(*) filter (where ${buckets.despachadas})::int as shipped,
        count(*) filter (where ${buckets.pendientes})::int as today,
        count(*) filter (where ${buckets.arrastre})::int as backlog
      from scoped
    ), sizing as (
      select *, ${countColumn} as total, greatest(1, ceil(${countColumn}::numeric / $3::int)::int) as pages from counts
    ), position as (
      select *, least($2::int, pages) as page from sizing
    ), options as (
      select
        coalesce(array_agg(city order by city) filter (where city <> ''), array[]::text[]) as cities,
        coalesce(array_agg(carrier order by carrier) filter (where carrier <> ''), array[]::text[]) as carriers
      from (
        select payload->>'city' as city, payload->>'carrier' as carrier
        from available_guides ${module === "guias" ? "where " + active : ""} group by grouping sets ((payload->>'city'), (payload->>'carrier'))
      ) as distinct_options
    )
    select jsonb_build_object('created', created, 'shipped', shipped, 'today', today, 'backlog', backlog) as counts,
      available, total, page, pages, cities, carriers,
      coalesce((
        select jsonb_agg(result.payload order by result.created desc, result.id desc) from (
          select id, ${observedState} as payload, payload->>'created' as created from scoped
          ${group ? "where " + buckets[group] : ""}
          order by payload->>'created' desc, id desc
          limit $3 offset (position.page - 1)::bigint * $3
        ) as result
      ), '[]'::jsonb) as rows,
      ${tracking ? `coalesce(${selected}, case when jsonb_array_length(hits.matches)=1 then hits.matches->0 end)` : selected} as selected,
      ${tracking ? "hits.matches" : "'[]'::jsonb"} as matches
    from position cross join options
    ${tracking ? `cross join lateral (
      select coalesce(jsonb_agg(m.payload order by m.created desc) filter (where m.direct = m.best), '[]'::jsonb) as matches
      from (
        select ${observedState} as payload, payload->>'created' as created, direct, max(direct) over () as best
        from (select payload, to_char(updated at time zone 'America/Bogota','YYYY-MM-DD') as observed,
          case when (${exact}) then 1 else 0 end as direct
          from logistica.guides where (${exact}) or (${recipient})) matched
        order by direct desc, created desc limit 25
      ) m
    ) hits` : ""}`,
  };
}
