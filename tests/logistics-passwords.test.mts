import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

test("El restablecimiento de Logística protege las cuentas de Ventas y permite cambiar la propia contraseña", () => {
  const source = readFileSync(new URL("../lib/logistics-passwords.ts", import.meta.url), "utf8");
  const authorization = source.match(/with authorized as materialized \(\s*([\s\S]+?)\s+for share\s*\), changed as \(/)?.[1];
  const update = source.match(/(update auth\.users target set[\s\S]+?)\s+returning target\.id/)?.[1];
  assert.ok(authorization && update, "La prueba necesita la autorización y el UPDATE de producción");

  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      attach database ':memory:' as auth;
      attach database ':memory:' as logistica;
      attach database ':memory:' as nomada;
      create table auth.users (id text primary key, password text, updated_at text);
      create table logistica.users (id text primary key, active boolean, role text, extra_roles text, self_managed boolean not null default false);
      create table nomada.profiles (id text primary key, active boolean);
      insert into auth.users (id, password) values
        ('admin', 'hash-admin'), ('logistica', 'hash-logistica'), ('ventas', 'hash-ventas'), ('inactiva', 'hash-inactiva');
      insert into logistica.users (id, active, role) values
        ('admin', true, 'administrador'), ('logistica', true, 'pqrs'), ('ventas', true, 'pqrs'), ('inactiva', true, 'pqrs');
      insert into nomada.profiles values ('admin', true), ('ventas', true), ('inactiva', false);
      insert into auth.users (id, password) values ('protegida', 'hash-protegida');
      insert into logistica.users (id, active, role, self_managed) values ('protegida', true, 'administrador', true);
    `);
    db.function("now", () => "2026-12-03T12:00:00Z");
    // SQLite ejecuta la selección y el UPDATE reales, sin el bloqueo de fila ni el CTE de auditoría de PostgreSQL.
    const statement = db.prepare(`with authorized as (${authorization.replace("'administrador'=any(extra_roles)", "false")})
      ${update.replace("update auth.users target", "update auth.users as target")}`);
    const password = db.prepare("select password from auth.users where id=?");
    for (const [target, permitted] of [["ventas", false], ["inactiva", false], ["protegida", false], ["logistica", true], ["admin", true]] as const) {
      const previous = password.get(target)?.password;
      const result = statement.run({ $1: "admin", $2: target, $3: "hash-nuevo", $4: "hash-admin" });
      assert.equal(result.changes, permitted ? 1 : 0, target);
      assert.equal(password.get(target)?.password, permitted ? "hash-nuevo" : previous, target);
    }
    assert.equal(statement.run({ $1: "protegida", $2: "protegida", $3: "hash-propio", $4: "hash-protegida" }).changes, 1);
    assert.equal(password.get("protegida")?.password, "hash-propio");
  } finally {
    db.close();
  }
});

test("Los cambios de acceso de una cuenta protegida requieren que el actor sea el titular", () => {
  const source = readFileSync(new URL("../lib/logistics-store.ts", import.meta.url), "utf8");
  const upsert = source.match(/insert into logistica\.users as account[\s\S]+?returning id/)?.[0];
  assert.ok(upsert);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      attach database ':memory:' as logistica;
      create table logistica.users (id text primary key, name text, role text, active boolean, extra_roles text, self_managed boolean);
      insert into logistica.users values ('titular', 'Titular', 'administrador', true, '', true), ('otro', 'Otro', 'administrador', true, '', false);
    `);
    const sqliteUpsert = upsert.replace(/::(?:uuid|text\[\]|text|boolean)/g, "").replace("'administrador'=any($6)", "$6='administrador'");
    const change = db.prepare(`with authorized(id) as (select $5) ${sqliteUpsert}`);
    const update = (actor: string, target: string, role: string, active: number) =>
      change.get({ $1: target, $2: "Nuevo nombre", $3: role, $4: active, $5: actor, $6: "" });
    assert.equal(update("otro", "titular", "pqrs", 0), undefined);
    const findProfile = db.prepare("select name, role, active from logistica.users where id='titular'");
    assert.deepEqual({ ...findProfile.get() }, { name: "Titular", role: "administrador", active: 1 });
    assert.equal(update("titular", "titular", "administrador", 1)?.id, "titular");
    assert.equal(update("titular", "otro", "pqrs", 0)?.id, "otro");
  } finally {
    db.close();
  }
});
