import { createSign, randomUUID } from "node:crypto";
import { parseSheets, type Sheet } from "./ingestion";
import { database, type Queryable } from "./store";

const tokenEndpoint = "https://oauth2.googleapis.com/token";

export async function readGoogleRanges(sheetId: string, ranges: string[], formatted = false) {
  const { GOOGLE_SERVICE_EMAIL: email, GOOGLE_PRIVATE_KEY: key } = process.env;
  if (!sheetId || !email || !key) throw new Error("Google Sheets sin configurar");
  const now = Math.floor(Date.now() / 1000);
  const encode = (payload: object) => Buffer.from(JSON.stringify(payload)).toString("base64url");
  const jwt = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
    iss: email, aud: tokenEndpoint, scope: "https://www.googleapis.com/auth/spreadsheets.readonly", iat: now, exp: now + 3600,
  });
  const signature = createSign("RSA-SHA256").update(jwt).sign(key.replaceAll("\\n", "\n"), "base64url");
  const response = await fetch(tokenEndpoint, {
    method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt + "." + signature }),
    signal: AbortSignal.timeout(12000), cache: "no-store",
  });
  if (!response.ok) throw new Error("Google rechazó la identidad de servicio");
  const token = (await response.json()).access_token as string | undefined;
  if (!token) throw new Error("Respuesta de autenticación incompleta");
  const params = new URLSearchParams({ valueRenderOption: formatted ? "FORMATTED_VALUE" : "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" });
  ranges.forEach((range) => params.append("ranges", range));
  const source = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values:batchGet?${params}`, {
    headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(20000), cache: "no-store",
  });
  if (!source.ok) throw new Error("Google Sheets no respondió con datos válidos");
  const data: { valueRanges?: { values?: Sheet }[] } = await source.json();
  if (data.valueRanges?.length !== ranges.length) throw new Error("Faltan rangos en la respuesta");
  return data.valueRanges.map((entry) => entry.values ?? []);
}

async function readSheets() {
  const { GOOGLE_SHEET_ID: sheetId, GOOGLE_ALIAS_TAB: aliasTab } = process.env;
  const tabs = [process.env.GOOGLE_SALES_TAB || "VENTAS", process.env.GOOGLE_CATALOG_TAB || "CATALOGO_POST_IDS", ...(aliasTab ? [aliasTab] : [])];
  const data = await readGoogleRanges(sheetId ?? "", tabs.map((tab) => "'" + tab.replaceAll("'", "''") + "'"));
  return parseSheets(data[0], data[1], data[2]);
}

async function logRun(db: Queryable, actor: string, id: string, status: string, counts: number[], duration: number, message: string | null) {
  await db.query("insert into nomada.sync_runs(id,status,received,accepted,errors,duration,message) values($1,$2,$3,$4,$5,$6,$7)",
    [id, status, ...counts, duration, message]);
  await db.query("insert into nomada.audit_logs(actor,action,target) values($1,$2,$3)", [actor, "Sincronización " + status, id]);
}

export async function syncSales(actor: string): Promise<"ok" | "busy" | "failed"> {
  const connection = await database("sync").connect();
  const id = randomUUID();
  const start = Date.now();
  try {
    await connection.query("begin");
    const { rows } = await connection.query<{ acquired: boolean }>("select pg_try_advisory_xact_lock(109218172) as acquired");
    if (!rows[0].acquired) {
      await connection.query("rollback");
      return "busy";
    }
    const batch = await readSheets();
    if (batch.received && !batch.orders.length) throw new Error("Sin filas válidas");
    if (!batch.received && (await connection.query("select 1 from nomada.sales_orders limit 1")).rowCount) {
      throw new Error("Lectura vacía con histórico existente");
    }
    await connection.query(`insert into nomada.post_catalog(id,name,campaign,product,active)
      select id,name,campaign,product,active from jsonb_to_recordset($1::jsonb)
      as r(id text,name text,campaign text,product text,active boolean)
      on conflict(id) do update set name=excluded.name,campaign=excluded.campaign,product=excluded.product,active=excluded.active
      where (nomada.post_catalog.name,nomada.post_catalog.campaign,nomada.post_catalog.product,nomada.post_catalog.active)
        is distinct from (excluded.name,excluded.campaign,excluded.product,excluded.active)`,
    [JSON.stringify(batch.catalog)]);
    await connection.query(`insert into nomada.sales_orders(id,date,post,city,original_city,region,amount,status,updated)
      select id,date,post,city,"originalCity",region,amount,status,nullif(updated,'')::timestamptz
      from jsonb_to_recordset($1::jsonb) as r(id text,date date,post text,city text,"originalCity" text,region text,amount numeric,status text,updated text)
      on conflict(id) do update set date=excluded.date,post=excluded.post,city=excluded.city,
      original_city=excluded.original_city,region=excluded.region,amount=excluded.amount,status=excluded.status,
      updated=excluded.updated,ingested_at=now()
      where (nomada.sales_orders.updated is null or excluded.updated >= nomada.sales_orders.updated)
        and (nomada.sales_orders.date,nomada.sales_orders.post,nomada.sales_orders.city,nomada.sales_orders.original_city,
          nomada.sales_orders.region,nomada.sales_orders.amount,nomada.sales_orders.status,nomada.sales_orders.updated)
        is distinct from (excluded.date,excluded.post,excluded.city,excluded.original_city,
          excluded.region,excluded.amount,excluded.status,excluded.updated)`, [JSON.stringify(batch.orders)]);
    await logRun(connection, actor, id, "exitosa", [batch.received, batch.orders.length, batch.issues.length], Date.now() - start, null);
    await connection.query(`insert into nomada.data_quality_issues(run_id,kind,reference,detail)
      select $1,kind,reference,detail from jsonb_to_recordset($2::jsonb) as r(kind text,reference text,detail text)`,
    [id, JSON.stringify(batch.issues)]);
    await connection.query("commit");
    return "ok";
  } catch {
    await connection.query("rollback");
    await connection.query("begin");
    try {
      await logRun(connection, actor, id, "fallida", [0, 0, 1], Date.now() - start, "Revisar origen, configuración y formato de las pestañas");
      await connection.query("commit");
    } catch {
      await connection.query("rollback");
    }
    return "failed";
  } finally {
    connection.release();
  }
}
