import { officeArrival } from "./delivery-alerts";
import { originalGuideEvents } from "./effi-insights";
import type { Guide } from "./logistics";
import { demo } from "./store";

export async function officeEntryDate(guide: Guide, today: string) {
  if (!guide.active || guide.state !== "9") return null;
  if (demo) return guide.officeSince || null;
  const events = await originalGuideEvents(guide.id, guide.created.slice(0,10), today);
  return officeArrival(events);
}
