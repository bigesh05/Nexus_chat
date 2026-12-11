"use client";

import { useEffect } from "react";

// Per-device preferences, kept in this browser only.
const SOUND_KEY = "nexus:sound";
const PUSH_KEY = "nexus:push";
const PUSH_PROMPT_DISMISSED_KEY = "nexus:push-prompt-dismissed";

const read = (key: string) => (typeof window === "undefined" ? null : window.localStorage.getItem(key));
const write = (key: string, value: string) => {
  if (typeof window !== "undefined") window.localStorage.setItem(key, value);
};

export const isSoundEnabled = () => read(SOUND_KEY) !== "off";
export const setSoundEnabled = (enabled: boolean) => write(SOUND_KEY, enabled ? "on" : "off");

// "off" means the person switched push off on this device, so it is never turned back on by itself.
export const isPushOptedOut = () => read(PUSH_KEY) === "off";
export const setPushOptedOut = (optedOut: boolean) => write(PUSH_KEY, optedOut ? "off" : "on");

export const isPushPromptDismissed = () => read(PUSH_PROMPT_DISMISSED_KEY) === "1";
export const dismissPushPrompt = () => write(PUSH_PROMPT_DISMISSED_KEY, "1");

// Shows "(3) Nexus Chat" in the browser tab while there are unread messages.
export const useUnreadTitle = (unread: number, baseTitle = "Nexus Chat") => {
  useEffect(() => {
    document.title = unread > 0 ? `(${unread > 99 ? "99+" : unread}) ${baseTitle}` : baseTitle;
    return () => {
      document.title = baseTitle;
    };
  }, [baseTitle, unread]);
};
