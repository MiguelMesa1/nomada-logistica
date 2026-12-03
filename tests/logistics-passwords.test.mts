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
      create table logistica.users (id text primary key, active boolean, role text, extra_roles text);
      create table nomada.profiles (id text primary key, active boolean);
      insert into auth.users (id, password) values
        ('admin', 'hash-admin'), ('logistica', 'hash-logistica'), ('ventas', 'hash-ventas'), ('inactiva', 'hash-inactiva');
      insert into logistica.users (id, active, role) values
        ('admin', true, 'administrador'), ('logistica', true, 'pqrs'), ('ventas', true, 'pqrs'), ('inactiva', true, 'pqrs');
      insert into nomada.profiles values ('admin', true), ('ventas', true), ('inactiva', false);
    `);
    db.function("now", () => "2026-12-03T12:00:00Z");
    // SQLite ejecuta la selección y el UPDATE reales, sin el bloqueo de fila ni el CTE de auditoría de PostgreSQL.
    const statement = db.prepare(`with authorized as (${authorization.replace("'administrador'=any(extra_roles)", "false")})
      ${update.replace("update auth.users target", "update auth.users as target")}`);
    const password = db.prepare("select password from auth.users where id=?");
    for (const [target, permitted] of [["ventas", false], ["inactiva", false], ["logistica", true], ["admin", true]] as const) {
      const previous = password.get(target)?.password;
      const result = statement.run({ $1: "admin", $2: target, $3: "hash-nuevo", $4: "hash-admin" });
      assert.equal(result.changes, permitted ? 1 : 0, target);
      assert.equal(password.get(target)?.password, permitted ? "hash-nuevo" : previous, target);
    }
  } finally {
    db.close();
  }
});
