"use client";

import { useEffect, useState } from "react";
import { getPushState, registerPushToken } from "../lib/push";
import { dismissPushPrompt, isPushPromptDismissed } from "../lib/preferences";

// A small, dismissible nudge to turn on push. Browsers only allow the permission
// prompt after a tap, so we ask here instead of on page load.
export default function NotificationPrompt({ userId }: { userId: string }) {
  const [show, setShow] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (isPushPromptDismissed()) return;
    void getPushState().then((state) => setShow(state === "off" && Notification.permission === "default"));
  }, []);

  if (!show) return null;

  return (
    <div className="mx-3 mb-2 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-900/40">
      <p className="text-xs text-indigo-900 dark:text-indigo-200">Get notified when a new message arrives, even with the app closed.</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={isBusy}
          onClick={async () => {
            setIsBusy(true);
            await registerPushToken(userId, { prompt: true });
            dismissPushPrompt();
            setShow(false);
          }}
          className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
        >
          Turn on
        </button>
        <button
          type="button"
          onClick={() => {
            dismissPushPrompt();
            setShow(false);
          }}
          className="px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
        >
          Not now
        </button>
      </div>
    </div>
  );
}
