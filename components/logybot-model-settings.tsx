import Link from "next/link";
import { Settings2 } from "lucide-react";
import { configureLogybotModel } from "@/app/logistics-assistant-actions";
import { RefreshLogybotModels } from "@/components/refresh-logybot-models";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LogisticsProfile } from "@/lib/logistics";
import { getLogybotModel, listLogybotModels, logybotModelSettingsUrl } from "@/lib/logybot-models";

const errors = {
  missing: "Configura OPENAI_API_KEY en el servidor para consultar el catálogo.",
  permission: "Revisa la clave de OpenAI y habilita el permiso de lectura de Models.",
  unavailable: "OpenAI no respondió con el catálogo. Puedes actualizar la lista.",
};

export async function LogybotModelSettings({ actor, open }: { actor: LogisticsProfile; open: boolean }) {
  if (actor.role !== "administrador") return null;
  const [active, catalog] = await Promise.all([getLogybotModel(), open ? listLogybotModels() : null]);
  return <Card id="modelo-logybot">
    <CardHeader><div className="coverage-title"><span className="coverage-emblem"><Settings2 size={21} aria-hidden="true" /></span>
      <div><CardTitle>Modelo de Logybot</CardTitle><CardDescription>Modelo activo · {active}</CardDescription></div></div>
      <Link className="button button-outline" prefetch={false}
        href={(open ? "/?modulo=administracion" : logybotModelSettingsUrl) + "#modelo-logybot"}>
        {open ? "Cerrar configuración" : "Elegir modelo"}
      </Link>
    </CardHeader>
    {catalog ? <CardContent className="logybot-model-panel">
      {catalog.error ? <p role="status" className="muted">{errors[catalog.error]}</p> : catalog.models.length ? (
        <form className="filters" action={configureLogybotModel}>
          <label>Modelo de OpenAI<select name="modelo" defaultValue={catalog.models.includes(active) ? active : ""} required>
            <option value="" disabled>Elige un modelo</option>
            {catalog.models.map((model) => <option key={model}>{model}</option>)}
          </select></label>
          <Button type="submit">Guardar modelo</Button>
        </form>
      ) : <p className="muted">El catálogo del proyecto no trae modelos de texto para Logybot.</p>}
      {catalog.error !== "missing" ? <RefreshLogybotModels /> : null}
    </CardContent> : null}
  </Card>;
}
