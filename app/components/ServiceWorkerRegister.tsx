"use client";

import { useEffect } from "react";
import { SERVICE_WORKER_URL } from "../lib/sw";

// Registers the app's service worker on every page, so the app can be installed
// and shows an offline page instead of the browser's error.
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(SERVICE_WORKER_URL).catch((error) => {
      console.warn("Service worker registration failed:", error);
    });
  }, []);

  return null;
}
