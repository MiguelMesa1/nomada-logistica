import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

type CoverageSource = { id: number; name: string; carrier: string; entries: number };
type PaymentSummary = { payment: number; entries: number; carriers: string[] };
type CarrierPayment = { payment: number; entries: number; withoutOrigin: number };
type CoverageRow = {
  id: number;
  carrier: string;
  source: string;
  origin: string;
  originDepartment: string;
  destination: string;
  department: string;
  payment: number;
  fields: Record<string, string>;
  sourceRow: number;
  sourceColumn: number | null;
};

export function destinationKey(value: string) {
  return value.normalize("NFKD").toLocaleLowerCase("es-CO").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const destinationAliases = [
  ["Bogotá", "Bogotá D.C.", "Bogotá DC", "Santafé de Bogotá", "Santa Fe de Bogotá"],
  ["Cali", "Santiago de Cali"],
  ["Cúcuta", "San José de Cúcuta"],
].map(([name, ...aliases]) => ({ name, keys: [name, ...aliases].map(destinationKey) }));

export function destinationCityKeys(value: string) {
  const key = destinationKey(value);
  return destinationAliases.find(({ keys }) => keys.includes(key))?.keys ?? [key];
}

type DestinationSuggestion = { name: string; department: string };

function spellingDistance(input: string, candidate: string) {
  let earlier: number[] = [];
  let previous = Array.from({ length: candidate.length + 1 }, (_, index) => index);
  for (let i = 1; i <= input.length; i++) {
    const current = [i];
    for (let j = 1; j <= candidate.length; j++) {
      const substitution = previous[j - 1] + Number(input[i - 1] !== candidate[j - 1]);
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, substitution);
      if (i > 1 && j > 1 && input[i - 1] === candidate[j - 2] && input[i - 2] === candidate[j - 1]) {
        current[j] = Math.min(current[j], earlier[j - 2] + 1);
      }
    }
    earlier = previous;
    previous = current;
  }
  return previous[candidate.length];
}

function findSimilarDestinations(catalog: DatabaseSync, key: string, sources: number[]) {
  if (!sources.length || key.length < 4 || key.length > 64) return [];
  const places = catalog.prepare(`
    select p.name, p.department, p.search from places p
    where p.id<>0 and exists (select 1 from routes r where r.destination=p.id and r.source in (${sources.map(() => "?").join(",")}))`
  ).all(...sources) as (DestinationSuggestion & { search: string })[];
  const compact = key.replaceAll(" ", "");
  const maxDistance = compact.length < 7 ? 1 : 2;
  const matches = new Map<string, { name: string; departments: Map<string, string>; distance: number }>();
  for (const { name, department, search } of places) {
    if (search === key) continue;
    const candidate = search.replaceAll(" ", "");
    if (Math.abs(candidate.length - compact.length) > maxDistance) continue;
    const distance = spellingDistance(compact, candidate);
    if (distance > maxDistance) continue;
    const match = matches.get(search) ?? { name, departments: new Map<string, string>(), distance };
    if (department) match.departments.set(destinationKey(department), department);
    matches.set(search, match);
  }
  return [...matches.values()].sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name, "es-CO"))
    .slice(0, 5).map(({ name, departments }) => ({ name,
      department: departments.size === 1 ? [...departments.values()][0] : "" }));
}

export function isExcludedCarrier(value: string) {
  return destinationKey(value).split(" ").includes("servientrega");
}

let catalog: DatabaseSync | undefined;
let recoveredCatalogPath: string | undefined;
let sourceCatalog: CoverageSource[] | undefined;
let regions: { id: number; search: string }[] | undefined;
const coveragePageSize = 30;
const destinationPaymentSheets = new Set(["COORDINADORA CON RECAUDO", "TCC"]);
export const isDestinationPaymentSheet = (sheet: string) => destinationPaymentSheets.has(sheet);
export const defaultCoverageOrigin = "Bogotá";
export const defaultDestinationCarriers = ["Coordinadora", "Inter Rapidísimo"] as const;

export function destinationCatalogPath() {
  if (recoveredCatalogPath) return recoveredCatalogPath;
  const file = path.join(process.cwd(), "data", "destinos.sqlite");
  if (existsSync(file) || process.env.VERCEL_ENV === "production" || process.env.DATABASE_URL || process.env.EFFI_API_KEY) return file;
  return path.join(process.cwd(), "data", "destinos-demo.sql");
}

export function useRecoveredDestinationCatalog(file: string) {
  const recovered = new DatabaseSync(file, { readOnly: true });
  try {
    recovered.prepare("select id, name, carrier, entries from sources limit 1").get();
  } catch (error) {
    recovered.close();
    throw error;
  }
  catalog?.close();
  catalog = recovered;
  recoveredCatalogPath = file;
  sourceCatalog = undefined;
  regions = undefined;
}

function openCatalog() {
  if (catalog) return catalog;
  const file = destinationCatalogPath();
  if (!existsSync(file)) return null;
  if (!file.endsWith(".sql")) return catalog = new DatabaseSync(file, { readOnly: true });

  const demoCatalog = new DatabaseSync(":memory:");
  demoCatalog.exec(readFileSync(file, "utf8"));
  demoCatalog.exec("pragma query_only = on");
  return catalog = demoCatalog;
}

function destinationSources() {
  if (sourceCatalog) return sourceCatalog;
  const catalog = openCatalog();
  if (!catalog) return [];
  return sourceCatalog = (catalog.prepare("select id, name, carrier, entries from sources order by id").all() as CoverageSource[])
    .filter(({ carrier, name }) => !isExcludedCarrier(carrier) && (carrier !== "Coordinadora" || name === "COORDINADORA CON RECAUDO"));
}

export function destinationCarriers() {
  return [...new Set(destinationSources().map(({ carrier }) => carrier))].sort((a, b) => a.localeCompare(b, "es-CO"));
}

export function destinationCoverage(query: URLSearchParams, enabled: readonly string[] = defaultDestinationCarriers) {
  const catalog = openCatalog();
  const sources = destinationSources().filter(({ carrier }) => enabled.includes(carrier));
  const carriers = [...new Set(sources.map(({ carrier }) => carrier))].sort((a, b) => a.localeCompare(b, "es-CO"));
  const input = query.get("buscar")?.trim().slice(0, 120) ?? "";
  const general = query.get("general") === "1" ? "1" : "";
  const origin = general ? "" : query.get("origen")?.trim() ?? (query.has("fuente") ? "" : defaultCoverageOrigin);
  const requestedCarrier = query.get("transportadora") ?? "";
  const requestedTab = query.get("fuente") ?? "";
  const typedCarrier = destinationCarriers().find((item) => destinationKey(item) === destinationKey(input));
  const carrier = carriers.find((item) => item === (requestedCarrier || typedCarrier)) ?? "";
  const search = carrier && destinationKey(input) === destinationKey(carrier) ? "" : input;
  const tab = sources.find(({ name, carrier: owner }) => name === requestedTab && (!carrier || owner === carrier))?.name ?? "";
  const excluded = Boolean((requestedCarrier || typedCarrier) && !carrier || requestedTab && !tab);
  const payment = query.get("recaudo") ?? "";
  const selectedPayment = ["si", "no", "pendiente"].includes(payment) ? payment : "";
  const filters = { buscar: search, origen: origin, general, transportadora: carrier, fuente: tab, recaudo: selectedPayment };
  const destination = destinationKey(search);
  const destinationNames = destinationCityKeys(search);
  const destinationSearch = destinationAliases.find(({ keys }) => keys.includes(destination))?.name ?? search;
  const originKey = destinationKey(origin);
  const searched = Boolean(destination || (query.has("origen") && originKey) || carrier || tab || selectedPayment || excluded);
  const summary: PaymentSummary[] = [1, -1, 0].map((value) => ({ payment: value, entries: 0, carriers: [] }));
  if (!catalog) return { catalogAvailable: false, sources, carriers, filters, catalogEntries: 0, searched,
    total: 0, page: 1, pages: 1, summary, carrierResults: [], rows: [], destinationSearch, suggestions: [] as DestinationSuggestion[] };

  const catalogEntries = sources.reduce((total, source) => total + source.entries, 0);
  const sourceIds = excluded ? [] : sources
    .filter((source) => (!carrier || source.carrier === carrier) && (!tab || source.name === tab))
    .map(({ id }) => id);
  const conditions = [sourceIds.length ? `r.source in (${sourceIds.map(() => "?").join(",")})` : "0"];
  const params: SQLInputValue[] = [...sourceIds];

  if (destination) {
    // Prefer the named municipality, including department qualifiers from the workbook.
    const namedPlace = catalog.prepare("select 1 from places where search=? limit 1").get(destination);
    if (destinationNames.length > 1) {
      const aliases = destinationNames.map(() => "(search=? or (search >= ? and search < ?))").join(" or ");
      conditions.push(`r.destination in (select id from places where ${aliases})`);
      params.push(...destinationNames.flatMap((name) => [name, name + " ", name + "!"]));
    } else if (namedPlace) {
      conditions.push("r.destination in (select id from places where search=? or (search >= ? and search < ?))");
      params.push(destination, destination + " ", destination + "!");
    } else {
      conditions.push("r.destination in (select id from places where search >= ? and search < ?)");
      params.push(destination, destination + "\uffff");
    }
  }
  const coordinadora = sources.find(({ carrier }) => carrier === "Coordinadora")?.id;
  if (general) {
    conditions.push("r.origin=0");
    if (coordinadora !== undefined) { conditions.push("r.source<>?"); params.push(coordinadora); }
  }
  if (originKey && sourceIds.length) {
    if (coordinadora !== undefined && !["bogota", "bogota dc", "bogota d c"].includes(originKey)) {
      conditions.push("r.source<>?");
      params.push(coordinadora);
    }
    const knownOrigin = "r.origin in (select id from places where search >= ? and search < ?)";
    const matchingOrigins = [knownOrigin];
    params.push(originKey, originKey + "\uffff");
    const destinationOnly = sources.filter(({ id, name }) => sourceIds.includes(id) && isDestinationPaymentSheet(name) && id !== coordinadora);
    if (coordinadora !== undefined && ["bogota", "bogota dc", "bogota d c"].includes(originKey)) {
      matchingOrigins.push("r.source=?");
      params.push(coordinadora);
    }
    if (destinationOnly.length) {
      matchingOrigins.push(`(r.origin=0 and r.source in (${destinationOnly.map(() => "?").join(",")}))`);
      params.push(...destinationOnly.map(({ id }) => id));
    }
    regions ??= (catalog.prepare(`
      select id, json_extract(fields, '$."Regional en la matriz"') as region from attributes
      where json_type(fields, '$."Regional en la matriz"')='text'
    `).all() as { id: number; region: string }[]).map(({ id, region }) => ({ id, search: destinationKey(region) }));
    const matchingRegions = regions.filter(({ search: region }) => region === originKey);
    if (matchingRegions.length) {
      matchingOrigins.push(`(r.origin=0 and r.attributes in (${matchingRegions.map(() => "?").join(",")}))`);
      params.push(...matchingRegions.map(({ id }) => id));
    }
    conditions.push("(" + matchingOrigins.join(" or ") + ")");
  }
  const paymentValue = selectedPayment === "si" ? 1 : selectedPayment === "no" ? -1 : 0;
  const where = "where " + conditions.join(" and ");
  const groups = searched ? catalog.prepare(`select r.source, r.payment, count(*) as entries from routes r ${where} group by r.source, r.payment`)
    .all(...params) as { source: number; payment: number; entries: number }[] : [];
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const byCarrier = new Map<string, Map<number, CarrierPayment>>();
  for (const { source: id, payment, entries } of groups) {
    const source = sourceById.get(id);
    if (!source) continue;
    const payments = byCarrier.get(source.carrier) ?? new Map<number, CarrierPayment>();
    const current = payments.get(payment) ?? { payment, entries: 0, withoutOrigin: 0 };
    current.entries += entries;
    if (id !== coordinadora && isDestinationPaymentSheet(source.name)) current.withoutOrigin += entries;
    payments.set(payment, current);
    byCarrier.set(source.carrier, payments);
  }
  for (const item of summary) {
    item.carriers = carriers.filter((name) => byCarrier.get(name)?.has(item.payment));
    item.entries = item.carriers.reduce((sum, name) => sum + (byCarrier.get(name)?.get(item.payment)?.entries ?? 0), 0);
  }
  const carrierResults = carriers.flatMap((carrier) => {
    const matched = byCarrier.get(carrier);
    const payments = [1, -1, 0].flatMap((payment) => {
      const result = matched?.get(payment);
      return result ? [result] : [];
    });
    return payments.length ? [{ carrier, payments }] : [];
  });
  const total = summary.reduce((sum, item) => sum + (!selectedPayment || item.payment === paymentValue ? item.entries : 0), 0);
  const suggestions = destination && !total ? findSimilarDestinations(catalog, destination, sourceIds) : [];
  const pages = Math.max(1, Math.ceil(total / coveragePageSize));
  const requested = Number(query.get("pagina"));
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pages) : 1;
  const rowFilter = selectedPayment ? `${where} and r.payment=?` : where;
  const rowParams = selectedPayment ? [...params, paymentValue] : params;
  const order = destination ? "r.payment=0, r.payment desc, r.source, r.id" : "r.source, r.id";
  const entries = !total ? [] : catalog.prepare(`
    select r.id, s.carrier, s.name as source, o.name as origin, o.department as originDepartment,
      d.name as destination, d.department, r.payment, a.fields, r.source_row as sourceRow, r.source_column as sourceColumn
    from (select * from routes r ${rowFilter} order by ${order} limit ? offset ?) r
    join sources s on s.id=r.source
    join places o on o.id=r.origin
    join places d on d.id=r.destination
    join attributes a on a.id=r.attributes
    order by ${order}`
  ).all(...rowParams, coveragePageSize, (page - 1) * coveragePageSize) as (Omit<CoverageRow, "fields"> & { fields: string })[];
  return { catalogAvailable: true, sources, carriers, filters, catalogEntries, searched, total, page, pages, summary, carrierResults, destinationSearch, suggestions,
    rows: entries.map((row): CoverageRow => ({ ...row, ...(row.carrier === "Coordinadora" ? { origin: defaultCoverageOrigin, originDepartment: "" } : {}),
      fields: JSON.parse(row.fields) as Record<string, string> })) };
}

export type DestinationCoverage = ReturnType<typeof destinationCoverage>;
