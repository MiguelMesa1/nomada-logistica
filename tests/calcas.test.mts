import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import sharp from "sharp";
import { canAccess, canManageCalcas } from "../lib/logistics.ts";

const source = readFileSync(new URL("../lib/calcas-store.ts",import.meta.url),"utf8");
const { outputText } = ts.transpileModule(source,{ compilerOptions:{ module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022,esModuleInterop:true } });
const exports = {} as typeof import("../lib/calcas-store");
runInNewContext(outputText,{ exports,Buffer,Map,
  require(name:string) {
    if (name === "node:crypto") return { randomUUID: () => "fixture" };
    if (name === "sharp") return sharp;
    if (name === "./logistics") return { canManageCalcas };
    assert.equal(name,"./store");
    return { demo:true, database: () => { throw Error("Sin base de datos real"); } };
  },
});
const actor = { id:"bodega",name:"Bodega",role:"bodega",active:true } as const;
const reader = { ...actor, role:"recuperacion" } as const;
const details = { name:"Calca de prueba",reference:"",brand:"Marca" };

test("Todos consultan calcas y solo Bodega y Administración pueden modificarlas", async () => {
  for (const role of ["administrador","bodega","pqrs","recuperacion"] as const) assert(canAccess(role,"calcas"));
  assert.equal(await exports.saveCalca(reader,null,details,3,null),false);
  assert.equal(await exports.saveCalca(actor,null,details,3,null),true);
  assert.equal(await exports.adjustCalca(reader,"fixture",1),false);
  assert.equal(await exports.adjustCalca(actor,"fixture",-4),false);
  assert.equal(await exports.adjustCalca(actor,"fixture",-2),true);
  assert.equal(await exports.adjustCalca(actor,"fixture",5),true);
  assert.equal((await exports.listCalcas())[0].quantity,6);
  assert.equal(await exports.saveCalca(actor,"fixture",{...details,name:"Calca editada"},0,null),true);
  assert.equal((await exports.listCalcas())[0].quantity,6);
  assert.equal(await exports.saveCalca(actor,"fixture",details,8,null,3),false);
  assert.equal(await exports.saveCalca(actor,"fixture",details,8,null,6),true);
  assert.equal((await exports.listCalcas())[0].quantity,8);
  assert.equal(await exports.removeCalca(reader,"fixture",6),false);
  assert.equal(await exports.removeCalca(actor,"fixture",3),false);
  assert.equal(await exports.removeCalca(actor,"fixture",8),true);
  assert.equal((await exports.listCalcas()).length,0);
  assert.equal(await exports.removeCalca(actor,"fixture",6),false);
});

test("La cantidad exige unidades enteras y las fotos se validan y comprimen", async () => {
  assert.equal(exports.calcaQuantity("2"),2);
  assert.equal(exports.calcaQuantity("-1"),null);
  assert.equal(exports.calcaQuantity("1.5"),null);
  assert.equal(exports.calcaQuantity("10000001"),null);
  const png = await sharp({create:{width:40,height:40,channels:3,background:"#ffff00"}}).png().toBuffer();
  const image = await exports.prepareCalcaPhoto(new File([new Uint8Array(png)],"test.png"));
  assert(image);
  assert.equal((await sharp(image).metadata()).format,"webp");
  assert.equal(await exports.prepareCalcaPhoto(new File(["not an image"],"fake.png")),null);
});
