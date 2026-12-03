import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { Pool } from "pg";
import { acquireDatabaseConnection, database, isTransientDatabaseError } from "../lib/database.ts";

const poolTimeout = () => new Error("timeout exceeded when trying to connect");

test("Reintenta una vez cuando el pool tarda en entregar una conexión", async () => {
  let attempts = 0;
  const connection = await acquireDatabaseConnection(async () => {
    if (++attempts === 1) throw poolTimeout();
    return "conexión";
  });
  assert.equal(connection, "conexión");
  assert.equal(attempts, 2);
});

test("El pool deja de reintentar cuando el fallo transitorio persiste", async () => {
  let attempts = 0;
  await assert.rejects(() => acquireDatabaseConnection(async () => {
    attempts++;
    throw poolTimeout();
  }), /timeout exceeded/);
  assert.equal(attempts, 2);
});

test("Distingue una pérdida de conexión de credenciales o errores SQL", async () => {
  const authentication = Object.assign(new Error("password authentication failed"), { code: "28P01" });
  const brokenWire = Object.assign(new Error("network connection lost"), { code: "ECONNRESET" });
  assert.equal(isTransientDatabaseError(new Error("could not connect", { cause: brokenWire })), true);
  assert.equal(isTransientDatabaseError(Object.assign(new Error("canceling statement"), { code: "57014" })), false);
  let attempts = 0;
  await assert.rejects(() => acquireDatabaseConnection(async () => {
    attempts++;
    throw authentication;
  }), authentication);
  assert.equal(attempts, 1);
});

test("Pool.query reintenta la adquisición sin volver a enviar una escritura que pudo ejecutarse", async (t) => {
  const oldUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://test@localhost/test";
  t.after(() => {
    if (oldUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = oldUrl;
  });
  const lost = Object.assign(new Error("connection lost after sending SQL"), { code: "ECONNRESET" });
  const client = Object.assign(new EventEmitter(), {
    release: t.mock.fn(),
    query: t.mock.fn((_sql: string, _values: unknown, callback: (error: Error) => void) => callback(lost)),
  });
  let attempts = 0;
  const checkout = t.mock.method(Pool.prototype, "connect", async () => {
    if (++attempts === 1) throw poolTimeout();
    return client;
  });
  await assert.rejects(database().query("update records set state='Completada'"), lost);
  assert.equal(checkout.mock.callCount(), 2);
  assert.equal(client.query.mock.callCount(), 1);
  assert.equal(client.release.mock.callCount(), 1);
});
