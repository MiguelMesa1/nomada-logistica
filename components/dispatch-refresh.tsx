"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const refreshInterval = 60_000;

export function DispatchRefresh() {
  const router = useRouter();
  useEffect(() => {
    let lastRefresh = Date.now();
    function refreshWhenVisible() {
      if (document.hidden || Date.now() - lastRefresh < refreshInterval) return;
      lastRefresh = Date.now();
      router.refresh();
    }

    const interval = window.setInterval(refreshWhenVisible, refreshInterval);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [router]);

  return null;
}
