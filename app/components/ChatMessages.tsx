"use client";

import Image from "next/image";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatMessageRecord } from "../lib/company-chat";

type Props = {
  messages: ChatMessageRecord[];
  // Messages with this senderRole are drawn on the right, as "mine".
  myRole: "user" | "admin";
  currentUserId: string;
  // Show the sender's name above messages from the other side (customers see which admin replied).
  showTheirNames?: boolean;
  emptyText: string;
  // Changes when another chat is opened, so the view jumps to its newest message.
  chatKey: string;
};

// How close to the bottom (px) still counts as "reading the latest messages".
const NEAR_BOTTOM_PX = 120;

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

const dayLabel = (date: Date) => {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(date) === dayKey(today)) return "Today";
  if (dayKey(date) === dayKey(yesterday)) return "Yesterday";
  return date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
};

export default function ChatMessages({ messages, myRole, currentUserId, showTheirNames, emptyText, chatKey }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const lastChatKeyRef = useRef<string | null>(null);
  const lastCountRef = useRef(0);
  const [unseenBelow, setUnseenBelow] = useState(0);

  const scrollToBottom = (smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    isNearBottomRef.current = true;
    setUnseenBelow(0);
  };

  // Follow new messages only when the reader is already at the bottom, or the newest one is theirs.
  useLayoutEffect(() => {
    const switchedChat = lastChatKeyRef.current !== chatKey;
    const added = messages.length - lastCountRef.current;
    lastChatKeyRef.current = chatKey;
    lastCountRef.current = messages.length;

    if (switchedChat) {
      scrollToBottom();
      return;
    }
    if (added <= 0) return;

    const newest = messages.at(-1);
    const sentByMe = newest?.senderId === currentUserId;
    if (isNearBottomRef.current || sentByMe) {
      scrollToBottom();
    } else {
      setUnseenBelow((count) => count + added);
    }
  }, [chatKey, currentUserId, messages]);

  // Images load after the first layout; keep the view pinned if the reader was at the bottom.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (isNearBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    Array.from(el.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [messages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) setUnseenBelow(0);
  };

  return (
    <div className="relative flex-1 min-h-0">
      <div ref={scrollRef} onScroll={onScroll} className="h-full p-4 md:p-8 overflow-y-auto">
        <div className="space-y-3">
          {messages.length === 0 && (
            <div className="text-center text-gray-400 py-10 text-sm">{emptyText}</div>
          )}

          {messages.map((message, index) => {
            const isMine = message.senderRole === myRole;
            const date = message.createdAt?.toDate?.();
            const previousDate = index > 0 ? messages[index - 1].createdAt?.toDate?.() : undefined;
            // A message still being saved has no time yet; it stays under the current day.
            const showDay = !!date && (!previousDate || dayKey(previousDate) !== dayKey(date));
            const showName =
              !!message.senderLabel &&
              ((!isMine && showTheirNames) || (isMine && message.senderId && message.senderId !== currentUserId));

            return (
              <Fragment key={message.id}>
                {showDay && date && (
                  <div className="flex justify-center py-2">
                    <span className="px-3 py-1 rounded-full bg-gray-200/70 dark:bg-slate-800 text-[11px] font-medium text-gray-600 dark:text-gray-300">
                      {dayLabel(date)}
                    </span>
                  </div>
                )}
                <div className={`flex ${isMine ? "justify-end" : "justify-start"} animate-fade-in-up`}>
                  <div
                    className={`max-w-[85%] sm:max-w-md px-4 py-2.5 rounded-2xl shadow-sm relative ${
                      isMine
                        ? "bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white rounded-br-none"
                        : "bg-white dark:bg-slate-800 text-gray-800 dark:text-gray-100 border border-gray-100 dark:border-slate-700 rounded-bl-none"
                    }`}
                  >
                    {showName && (
                      <p className={`text-[11px] font-semibold mb-1 ${isMine ? "text-indigo-100" : "text-indigo-600 dark:text-indigo-300"}`}>
                        {message.senderLabel}
                      </p>
                    )}
                    {message.imageUrl && (
                      <a href={message.imageUrl} target="_blank" rel="noopener noreferrer">
                        <Image
                          src={message.imageUrl}
                          alt="Image attachment"
                          width={1200}
                          height={900}
                          unoptimized
                          className="max-w-full h-auto max-h-80 object-contain rounded-xl mb-2"
                        />
                      </a>
                    )}
                    {message.text && (
                      <p className="whitespace-pre-wrap break-words leading-relaxed text-sm">{message.text}</p>
                    )}
                    <div className={`flex items-center mt-1.5 space-x-1 text-[10px] ${isMine ? "text-indigo-100 justify-end" : "text-gray-400 justify-start"}`}>
                      {date && (
                        <span>{date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                      )}
                      {isMine && (
                        <span className={`ml-1 font-bold ${message.seen ? "text-indigo-200" : "opacity-70"}`} aria-label={message.seen ? "Seen" : "Sent"}>
                          {message.seen ? "✓✓" : "✓"}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </Fragment>
            );
          })}
        </div>
      </div>

      {unseenBelow > 0 && (
        <button
          type="button"
          onClick={() => scrollToBottom(true)}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-indigo-600 text-white text-xs font-semibold shadow-lg hover:bg-indigo-700"
        >
          {unseenBelow === 1 ? "1 new message" : `${unseenBelow} new messages`} ↓
        </button>
      )}
    </div>
  );
}
