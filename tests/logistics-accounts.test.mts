import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import * as bcrypt from "bcryptjs";
import ts from "typescript";

const { outputText } = ts.transpileModule(readFileSync(new URL("../lib/logistics-accounts.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const account = {
  email: "persona@example.test", name: "Persona de prueba", password: "ClaveInicial1!",
  role: "bodega", extraRoles: [], avatar: 1,
};
const userId = "4a69dc87-e766-4cc7-9dd5-8b6a3b9f9dde";
const hash = bcrypt.hashSync(account.password, 4);

function fixture(existing: { id: string; recovery_password: string | null }[] = []) {
  const writes: unknown[][] = [];
  let signups = 0;
  const exports = {} as { createLogisticsAccount(actor: string, input: typeof account): Promise<string> };
  runInNewContext(outputText, {
    exports,
    process: { env: { INSFORGE_URL: "https://insforge.example.test", INSFORGE_API_KEY: "fixture" } },
    require(name: string) {
      if (name === "bcryptjs") return bcrypt;
      if (name === "@insforge/sdk") return { createAdminClient: () => ({ auth: { signUp: async () => {
        signups++;
        return { data: { accessToken: null, requireEmailVerification: false }, error: null };
      } } }) };
      assert.equal(name, "./store");
      return { database: () => ({ async query(sql: string, values: unknown[]) {
        if (sql.includes("as recovery_password")) return { rows: existing };
        assert.match(sql, /insert into logistica\.users/);
        writes.push(values);
        return { rowCount: 1 };
      } }) };
    },
  });
  return { create: (input = account) => exports.createLogisticsAccount("admin-fixture", input), writes, signups: () => signups };
}

test("Completa el alta aunque InsForge confirme la cuenta sin devolver un identificador", async () => {
  const fresh = fixture();
  assert.equal(await fresh.create(), "usuario-creado");
  assert.equal(fresh.signups(), 1);
  assert.equal(fresh.writes.length, 1);
  assert.equal(fresh.writes[0]?.[1], null);
  assert.equal(fresh.writes[0]?.[6], account.email);
});

test("Recupera un alta incompleta con su contraseña original sin volver a registrar el correo", async () => {
  const pending = fixture([{ id: userId, recovery_password: hash }]);
  assert.equal(await pending.create(), "usuario-creado");
  assert.equal(pending.signups(), 0);
  assert.equal(pending.writes[0]?.[1], userId);
});

test("No cambia la cuenta existente si ya tiene perfil o no se acredita la contraseña inicial", async () => {
  for (const recoveryPassword of [null, hash]) {
    const existing = fixture([{ id: userId, recovery_password: recoveryPassword }]);
    assert.equal(await existing.create({ ...account, password: "Distinta1!" }), "usuario-existe");
    assert.equal(existing.signups(), 0);
    assert.equal(existing.writes.length, 0);
  }
});
