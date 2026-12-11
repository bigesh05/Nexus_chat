"use client";

import { useEffect, useState } from "react";

// Chrome/Edge/Android fire this before showing their own install banner.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
  });
}

const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

const isIos = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export default function InstallAppButton() {
  const [mode, setMode] = useState<"installed" | "prompt" | "ios" | "none">("none");

  useEffect(() => {
    const update = () => {
      if (isStandalone()) setMode("installed");
      else if (deferredPrompt) setMode("prompt");
      else if (isIos()) setMode("ios");
      else setMode("none");
    };
    update();
    const onPrompt = () => setTimeout(update, 0);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", update);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", update);
    };
  }, []);

  if (mode === "none") return null;

  return (
    <div className="flex items-start justify-between gap-4 pt-1 border-t border-gray-100 dark:border-slate-800">
      <div className="pt-4">
        <p className="text-sm font-medium text-gray-800 dark:text-gray-100">Nexus Chat app</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          {mode === "installed"
            ? "You're using the installed app."
            : mode === "ios"
            ? "To install on iPhone or iPad: tap Share in Safari, then Add to Home Screen."
            : "Install Nexus Chat for its own window, home screen icon and faster start."}
        </p>
      </div>
      {mode === "prompt" && (
        <button
          type="button"
          onClick={async () => {
            if (!deferredPrompt) return;
            await deferredPrompt.prompt();
            await deferredPrompt.userChoice.catch(() => undefined);
            deferredPrompt = null;
            setMode(isStandalone() ? "installed" : "none");
          }}
          className="mt-4 shrink-0 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700"
        >
          Install
        </button>
      )}
    </div>
  );
}
