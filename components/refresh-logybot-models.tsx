"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

export function RefreshLogybotModels() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <div><Button variant="outline" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
    {pending ? "Actualizando…" : "Actualizar lista"}
  </Button></div>;
}
