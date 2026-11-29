"use client";
import { useEffect } from "react";
import { useFeature } from "./features";

/** Registers the service worker (installable app + offline page) when the PWA feature is on; unregisters it when off. No data is cached. */
export function PwaRegister() {
  const on = useFeature("pwa");
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (!on) {
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => undefined);
      return;
    }
    // service workers need a secure context: https or localhost
    if (location.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, [on]);
  return null;
}
