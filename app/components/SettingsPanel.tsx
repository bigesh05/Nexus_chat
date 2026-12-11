"use client";

import { useEffect, useState } from "react";
import { disablePush, getPushState, registerPushToken, type PushState } from "../lib/push";
import { isSoundEnabled, setSoundEnabled } from "../lib/preferences";
import InstallAppButton from "./InstallAppButton";

function Switch({
  checked,
  onChange,
  disabled,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  description?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{label}</p>
        {description && <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-50 ${
          checked ? "bg-indigo-600" : "bg-gray-300 dark:bg-slate-700"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </button>
    </div>
  );
}

const pushDescription: Record<PushState, string> = {
  on: "You'll get a notification for new messages, even when this tab is closed.",
  off: "Get a notification for new messages, even when this tab is closed.",
  blocked: "Notifications are blocked for this site. Allow them in your browser's site settings, then come back here.",
  unsupported: "This browser can't show push notifications. On iPhone, add Nexus Chat to your Home Screen first.",
};

export default function SettingsPanel({ userId }: { userId: string }) {
  // The panel only opens after a tap, so localStorage is available here.
  const [sound, setSound] = useState(() => isSoundEnabled());
  const [pushState, setPushState] = useState<PushState | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    void getPushState().then(setPushState);
  }, []);

  const togglePush = async (next: boolean) => {
    setIsBusy(true);
    if (next) await registerPushToken(userId, { prompt: true });
    else await disablePush(userId);
    setPushState(await getPushState());
    setIsBusy(false);
  };

  return (
    <div className="px-6 py-5 space-y-5">
      <Switch
        label="Message sound"
        description="Play a sound when a new message arrives while the app is open."
        checked={sound}
        onChange={(next) => {
          setSound(next);
          setSoundEnabled(next);
        }}
      />
      <Switch
        label="Push notifications on this device"
        description={pushState ? pushDescription[pushState] : "Checking..."}
        checked={pushState === "on"}
        disabled={isBusy || pushState === null || pushState === "blocked" || pushState === "unsupported"}
        onChange={(next) => void togglePush(next)}
      />
      <InstallAppButton />
    </div>
  );
}
