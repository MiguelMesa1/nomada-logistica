"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logisticsProfile } from "@/lib/logistics-auth";
import { canManageCalcas } from "@/lib/logistics";
import { adjustCalca, calcaId, calcaQuantity, prepareCalcaPhoto, saveCalca } from "@/lib/calcas-store";

export async function saveCalcaAction(previous: string, form: FormData) {
  const actor = await logisticsProfile();
  if (!actor || !canManageCalcas(actor.role)) return "No tienes permisos para editar calcas.";
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const id = field("id");
  const name = field("name"), reference = field("reference"), brand = field("brand");
  const quantity = id ? 0 : calcaQuantity(form.get("quantity"));
  if (id && !calcaId.test(id) || !name || name.length > 120 || !brand || brand.length > 80 || reference.length > 80 || quantity === null) {
    return "Revisa el nombre, la marca, el ID y la cantidad.";
  }
  const file = form.get("photo");
  const photo = file instanceof File && file.size ? await prepareCalcaPhoto(file) : null;
  if (file instanceof File && file.size && !photo) return "Selecciona una foto JPG, PNG o WebP de hasta 4 MB.";
  if (!await saveCalca(actor,id || null,{ name, reference, brand },quantity,photo).catch(() => false)) return "No se pudo guardar la referencia.";
  revalidatePath("/");
  redirect("/?modulo=calcas");
}

export async function adjustCalcaAction(previous: string, form: FormData) {
  const actor = await logisticsProfile();
  if (!actor || !canManageCalcas(actor.role)) return "Sin permiso de edición.";
  const id = String(form.get("id") ?? ""), direction = form.get("direction");
  const amount = calcaQuantity(form.get("amount"),1);
  if (!calcaId.test(id) || !amount || direction !== "+" && direction !== "-") return "Cantidad inválida.";
  if (!await adjustCalca(actor,id,direction === "+" ? amount : -amount).catch(() => false)) return "No se pudo ajustar el saldo. Revisa las existencias.";
  refresh();
  return "";
}
