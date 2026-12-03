"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function ShiftClock({ next }: { next: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setTimeout(() => router.refresh(), Math.max(0, next - Date.now()) + 100);
    const onReturn = () => { if (!document.hidden && Date.now() >= next) router.refresh(); };
    document.addEventListener("visibilitychange", onReturn);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onReturn); };
  }, [next, router]);
  return null;
}
