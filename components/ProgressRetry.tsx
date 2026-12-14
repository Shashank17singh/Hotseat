"use client";

import { useEffect } from "react";
import { retryProgress } from "@/lib/storage";

export function ProgressRetry() {
  useEffect(() => {
    let timer: number;
    let busy = false;
    let again = false;
    let stopped = false;
    let delay = 2000;
    async function flush() {
      if (busy) { again = true; return; }
      busy = true;
      const ok = await retryProgress().catch(() => false);
      busy = false;
      if (stopped) return;
      window.dispatchEvent(new Event("hotseat-retry-status"));
      if (ok) delay = 2000;
      if (again || !ok) {
        window.clearTimeout(timer);
        timer = window.setTimeout(flush, again ? 100 : delay);
        if (!ok) delay = Math.min(delay * 2, 120000);
        again = false;
      }
    }
    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, 100);
    }
    schedule();
    window.addEventListener("online", schedule);
    window.addEventListener("hotseat-resync", schedule);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("online", schedule);
      window.removeEventListener("hotseat-resync", schedule);
    };
  }, []);
  return null;
}
