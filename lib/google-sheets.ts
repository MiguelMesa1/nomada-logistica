import { createSign } from "node:crypto";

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
  const data: { valueRanges?: { values?: unknown[][] }[] } = await source.json();
  if (data.valueRanges?.length !== ranges.length) throw new Error("Faltan rangos en la respuesta");
  return data.valueRanges.map((entry) => entry.values ?? []);
}
