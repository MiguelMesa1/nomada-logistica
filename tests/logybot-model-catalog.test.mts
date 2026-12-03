import assert from "node:assert/strict";
import { test } from "node:test";
import { logybotTextModels } from "../lib/logybot-model-catalog.ts";

test("Acepta nuevos modelos de texto del catálogo y omite modelos especializados", () => {
  const data = [
    { id: "gpt-6-luna" },
    { id: "gpt-6.2-luna" },
    { id: "gpt-6.2-luna" },
    { id: "o3" },
    { id: "gpt-4o-realtime-preview" },
    { id: "gpt-3.5-turbo-instruct" },
    { id: "gpt-6.2-deep-research" },
    { id: "text-embedding-3-small" },
    { id: "ft:gpt-4.1-mini:organizacion:logistica" },
    { id: "gpt-image-1" },
    null,
  ];
  assert.deepEqual(new Set(logybotTextModels(data)), new Set([
    "gpt-6-luna", "gpt-6.2-luna", "o3", "ft:gpt-4.1-mini:organizacion:logistica",
  ]));
  assert.equal(logybotTextModels(data).length, 4);
});
