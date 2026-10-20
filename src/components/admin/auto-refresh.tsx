"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export const AUTO_REFRESH_MS = 60_000;

// Re-reads the page's server data every 60 seconds while the tab is in view
// (012 D2). No sound and no live push; a hidden tab refreshes once when it
// comes back after a full interval.
export function AutoRefresh({ everyMs = AUTO_REFRESH_MS }: { everyMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      last = Date.now();
      router.refresh();
    };
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, everyMs);
    const onVisible = () => {
      if (!document.hidden && Date.now() - last >= everyMs) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, everyMs]);

  return null;
}
