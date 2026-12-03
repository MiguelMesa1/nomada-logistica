import Link from "next/link";
import { markShiftNotice } from "@/app/logistics-actions";
import { shiftNoticeUrl, type ShiftNoticeType } from "@/lib/shift";
import { PendingSubmit } from "./pending-submit";

export function ShiftNoticeTabs({ type, seen }: { type: ShiftNoticeType; seen: boolean }) {
  return <nav className="log-segments" aria-label="Visibilidad de avisos del turno">
    <Link href={shiftNoticeUrl(type, false, 1)} aria-current={!seen ? "page" : undefined} prefetch={false}>Por atender</Link>
    <Link href={shiftNoticeUrl(type, true, 1)} aria-current={seen ? "page" : undefined} prefetch={false}>Vistos</Link>
  </nav>;
}

export function ShiftNoticeButton({ type, notice, seen, page }: { type: ShiftNoticeType; notice: string; seen: boolean; page: number }) {
  return <form action={markShiftNotice}>
    <input type="hidden" name="type" value={type} />
    <input type="hidden" name="key" value={notice} />
    <input type="hidden" name="seen" value={seen ? "0" : "1"} />
    <input type="hidden" name="page" value={page} />
    <PendingSubmit label={seen ? "Volver a pendientes" : "Marcar visto"} variant="outline" />
  </form>;
}
